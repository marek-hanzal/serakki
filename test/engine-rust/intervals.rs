use std::rc::Rc;

use serakki_engine::counter::CounterNumber;
use serakki_engine::create_runtime_item::create;
use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::game_tick::replay;
use serakki_engine::game_worker::{Engine, Outcome};
use serakki_engine::item_schedule::advance;
use serakki_engine::production_job::start_line;
use serakki_engine::runtime_admission::assert_valid;
use serakki_engine::runtime_check_result::RuntimeCheckIssue;
use serakki_engine::runtime_identity::RuntimeIdentity;
use serakki_engine::runtime_item::RuntimeItem;
use serakki_engine::schedule_issue::ScheduleIssueReason;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;

fn source() -> Value {
    serde_json::from_str(include_str!("intervals.json"))
        .expect("Synthetic Interval fixture must be valid JSON")
}

fn fixture(source: &Value) -> (GameConfig, RuntimeDraft) {
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Synthetic Interval Config must decode");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic Interval State must decode");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (config, RuntimeDraft::new(state))
}

fn owner<'a>(state: &'a CheckpointState, id: &str) -> &'a RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Expected Interval owner must remain alive")
}

fn steps(
    draft: &mut RuntimeDraft,
    count: usize,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) {
    for _ in 0..count {
        let step_start = draft.state.clone();
        advance(draft, &step_start, config, identity)
            .expect("Synthetic Interval step must settle successfully");
    }
}

// TS clockSchedule proves rejected consumption/remainders only for its scheduler. Rust must
// retain every consumed phase while an atomic blocked output and unavailable sibling do nothing.
#[test]
fn blocked_and_unavailable_pulses_consume_phase_without_output_or_revision() {
    let (config, mut draft) = fixture(&source());
    let original = draft.state.clone();
    let mut identity = RuntimeIdentity::new("intervals");
    steps(&mut draft, 1, &config, &mut identity);
    let clock = owner(&draft.state, "a-clock");
    let schedule = clock.schedule.as_ref().unwrap();
    assert_eq!(
        (
            schedule["z-block"].remaining_ms,
            schedule["z-block"].pulse_sequence
        ),
        (200, 1)
    );
    assert_eq!(
        (
            schedule["a-gated"].remaining_ms,
            schedule["a-gated"].pulse_sequence
        ),
        (100, 1)
    );
    assert_eq!(
        (
            schedule["phase"].remaining_ms,
            schedule["phase"].pulse_sequence
        ),
        (900, 0)
    );
    assert_eq!(clock.revision, owner(&original, "a-clock").revision);
    assert_eq!(clock.counters, owner(&original, "a-clock").counters);
    assert_eq!(draft.state.time, original.time);
    assert_eq!(
        owner(&draft.state, "z-sleeping").schedule.as_ref().unwrap()["phase"].remaining_ms,
        900
    );
    assert_eq!(draft.state.items.len(), original.items.len());
    assert!(draft.facts.is_empty());
    assert!(draft.state.jobs.is_empty());

    let clock = Rc::make_mut(&mut draft.state.items)
        .iter_mut()
        .find(|item| item.id == "a-clock")
        .unwrap();
    clock
        .counters
        .as_mut()
        .unwrap()
        .get_mut("pulses")
        .unwrap()
        .value = CounterNumber::from_hundredths(100).unwrap();
    clock.revision = "revision:external-counter".into();
    steps(&mut draft, 1, &config, &mut identity);
    let clock = owner(&draft.state, "a-clock");
    assert_eq!(
        clock.counters.as_ref().unwrap()["pulses"]
            .value
            .hundredths(),
        300
    );
    assert_eq!(
        clock.schedule.as_ref().unwrap()["a-gated"].pulse_sequence,
        2
    );
    assert_eq!(
        clock.schedule.as_ref().unwrap()["z-block"].pulse_sequence,
        1
    );
    assert_eq!(draft.facts.len(), 1);
    assert!(draft.state.jobs.is_empty());

    let clock = Rc::make_mut(&mut draft.state.items)
        .iter_mut()
        .find(|item| item.id == "a-clock")
        .unwrap();
    clock
        .counters
        .as_mut()
        .unwrap()
        .get_mut("pulses")
        .unwrap()
        .value = CounterNumber::from_hundredths(0).unwrap();
    start_line(&mut draft, "a-clock", "clear", &config, &mut identity).unwrap();
    steps(&mut draft, 1, &config, &mut identity);
    let clock = owner(&draft.state, "a-clock");
    assert_eq!(
        clock.counters.as_ref().unwrap()["pulses"]
            .value
            .hundredths(),
        300
    );
    assert_eq!(
        clock.schedule.as_ref().unwrap()["z-block"].pulse_sequence,
        2
    );
    assert_eq!(draft.state.jobs.len(), 1);
    assert_eq!(draft.state.jobs[0].remaining_ms, 100);
    let newborns: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.item_uid == "result")
        .collect();
    assert_eq!(newborns.len(), 2);
    for item in newborns {
        assert_eq!(item.schedule.as_ref().unwrap()["fresh"].remaining_ms, 100);
        assert_eq!(item.schedule.as_ref().unwrap()["fresh"].pulse_sequence, 0);
    }
}

// TS replacementSchedule covers preserved schedules across movement and fresh identities.
// Every step-start owner earns time even after a move; fresh identities wait for another step.
#[test]
fn step_start_cohort_ages_moved_owners_in_all_rooms_and_excludes_newborns() {
    let (config, mut draft) = fixture(&source());
    let step_start = draft.state.clone();
    for item in Rc::make_mut(&mut draft.state.items) {
        match item.id.as_str() {
            "a-clock" => item.location.space = REMOTE.into(),
            "z-sleeping" => item.location.space = HOME.into(),
            _ => {}
        }
    }
    let newborn: RuntimeItem = serde_json::from_value(json!({
        "id": "newborn", "itemUid": "result",
        "location": { "space": HOME, "position": { "x": 2, "y": 0 } },
        "schedule": { "fresh": { "remainingMs": 100, "pulseSequence": 0 } }
    }))
    .unwrap();
    Rc::make_mut(&mut draft.state.items).push(newborn.clone());
    let mut identity = RuntimeIdentity::new("cohort");
    advance(&mut draft, &step_start, &config, &mut identity).unwrap();
    assert_eq!(
        owner(&draft.state, "a-clock").schedule.as_ref().unwrap()["phase"].remaining_ms,
        900
    );
    assert_eq!(
        owner(&draft.state, "z-sleeping").schedule.as_ref().unwrap()["phase"].remaining_ms,
        900
    );
    assert_eq!(owner(&draft.state, "newborn"), &newborn);
    assert!(draft.facts.is_empty());

    // Replayed creation may reuse the retired ID and equal initial phase. Only the
    // old schedule object earned this step; value equality must not credit its successor.
    let mut retired = newborn;
    retired.id = "runtime:item:reused".into();
    let (_, mut reused) = fixture(&source());
    reused.state.items = vec![retired.clone()].into();
    let boundary = reused.state.clone();
    identity.begin_replay(vec!["reused".into(), "next-generation".into()]);
    let successor = create("result", retired.location.clone(), &config, &mut identity).unwrap();
    assert_eq!(successor.id, retired.id);
    assert_eq!(successor.schedule, retired.schedule);
    assert_eq!(identity.finish_replay().consumed, 2);
    Rc::make_mut(&mut reused.state.items)[0] = successor.clone();
    advance(&mut reused, &boundary, &config, &mut identity).unwrap();
    assert_eq!(reused.state.items[0], successor);
    assert!(reused.facts.is_empty());
    steps(&mut reused, 1, &config, &mut identity);
    assert_eq!(
        reused.state.items[0].schedule.as_ref().unwrap()["fresh"].pulse_sequence,
        1
    );

    // TS's duplicate-population fallback keeps the last ID ordinal. Distinct
    // receipt objects must not let the first alias earn or consume the last one's clock.
    let (_, mut duplicates) = fixture(&source());
    let mut first = successor;
    first.id = "same-clock".into();
    let mut last = first.clone();
    let phase = last.schedule.as_mut().unwrap().get_mut("fresh").unwrap();
    phase.remaining_ms = 50;
    phase.pulse_sequence = 7;
    duplicates.state.items = vec![first.clone(), last.clone()].into();
    let boundary = duplicates.state.clone();
    advance(&mut duplicates, &boundary, &config, &mut identity).unwrap();
    assert_eq!(duplicates.state.items[0], first);
    last.schedule
        .as_mut()
        .unwrap()
        .get_mut("fresh")
        .unwrap()
        .pulse_sequence = 8;
    assert_eq!(duplicates.state.items[1], last);
    assert!(duplicates.facts.is_empty());

    // Initial indexed mode stays first-occurrence after a layout change introduces
    // aliases. Removing [a,c] shifts old b out of hint 2; its own pulse must still
    // run and retire both b occurrences before final Runtime admission.
    let mut project = source();
    project["config"]["items"]["clock"]["interval"] = json!([{
        "uid":"phase","intervalMs":100,"type":"sequence","outcome":[{"type":"replace","itemUid":"result"}]
    }]);
    project["config"]["items"]["result"]["interval"][0]["outcome"] = json!([{"type":"remove"}]);
    let room = r#"["inventory","a","remote"]"#;
    let mut a = project["state"]["items"][1].clone();
    a["id"] = json!("a");
    a["inventories"] = json!({"remote":room});
    a["schedule"] = json!({"phase":{"remainingMs":100,"pulseSequence":0}});
    project["state"]["spaceUidByInstance"][room] = json!("remote");
    project["state"]["items"] = json!([
        a,
        {"id":"c","itemUid":"blocker","location":{"space":room,"position":{"x":0,"y":0}}},
        {"id":"runtime:item:b","itemUid":"result","location":{"space":HOME,"position":{"x":2,"y":0}},
         "schedule":{"fresh":{"remainingMs":100,"pulseSequence":0}}}
    ]);
    let (config, mut changed_layout) = fixture(&project);
    assert_valid(&changed_layout.state, &config).unwrap();
    identity.begin_replay(vec!["b".into(), "newborn-revision".into()]);
    steps(&mut changed_layout, 1, &config, &mut identity);
    assert!(changed_layout.state.items.is_empty());
    assert_valid(&changed_layout.state, &config).unwrap();
    assert_eq!(identity.finish_replay().consumed, 2);

    // Repairing b must not move c's still-valid hint off the newborn at slot 2.
    // Clocking old c would erase both aliases and incorrectly turn rejection into a commit.
    let mut project = source();
    project["config"]["items"]["clock"]["interval"] = json!([{
        "uid":"phase","intervalMs":100,"type":"sequence","outcome":[{"type":"replace","itemUid":"result"}]
    }]);
    project["config"]["items"]["passive"] = project["config"]["items"]["result"].clone();
    project["config"]["items"]["passive"]["uid"] = json!("passive");
    project["config"]["items"]["result"]["interval"][0]["outcome"] = json!([{"type":"remove"}]);
    let mut a = project["state"]["items"][1].clone();
    a["id"] = json!("a");
    a["schedule"] = json!({"phase":{"remainingMs":100,"pulseSequence":0}});
    project["state"]["items"] = json!([
        a,
        {"id":"b","itemUid":"passive","location":{"space":HOME,"position":{"x":1,"y":0}},
         "schedule":{"fresh":{"remainingMs":100,"pulseSequence":0}}},
        {"id":"runtime:item:c","itemUid":"result","location":{"space":HOME,"position":{"x":2,"y":0}},
         "schedule":{"fresh":{"remainingMs":100,"pulseSequence":0}}}
    ]);
    let (config, mut separate_hints) = fixture(&project);
    assert_valid(&separate_hints.state, &config).unwrap();
    identity.begin_replay(vec!["c".into(), "newborn-revision".into()]);
    steps(&mut separate_hints, 1, &config, &mut identity);
    assert_eq!(separate_hints.state.items.len(), 3);
    assert_eq!(
        owner(&separate_hints.state, "b").schedule.as_ref().unwrap()["fresh"].pulse_sequence,
        1
    );
    let error = assert_valid(&separate_hints.state, &config).unwrap_err();
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Expected duplicate-ID rejection")
    };
    let DomainError::RuntimeInvalid { result } = *domain else {
        panic!("Expected final Runtime admission")
    };
    assert_eq!(
        result.issues,
        vec![RuntimeCheckIssue::DuplicateItemId {
            item_id: "runtime:item:c".into()
        }]
    );
    assert_eq!(identity.finish_replay().consumed, 2);
}

// An accepted replacement shifts the later owner while a blocked replacement leaves
// the same cohort intact. The successor joins only the next step.
#[test]
fn replacement_during_interval_replay_keeps_later_owners_and_defers_the_successor() {
    let mut project = source();
    project["config"]["items"]["clock"]["interval"] = json!([
        {"uid":"z-block","intervalMs":250,"type":"sequence","outcome":[
            {"type":"replace","itemUid":"result"},
            {"type":"item","subject":"item","placement":"drop","itemUid":"result",
             "quantity":{"min":1,"max":1}}
        ]},
        {"uid":"a-gated","intervalMs":100,"type":"sequence","outcome":[
            {"type":"replace","itemUid":"result"}
        ]},
        {"uid":"phase","intervalMs":1000,"type":"sequence","outcome":[
            {"type":"time","time":100}
        ]}
    ]);
    let items = project["state"]["items"].as_array_mut().unwrap();
    items.retain(|item| item["id"] != "z-sleeping");
    items[0]["schedule"]["phase"]["remainingMs"] = json!(100);
    items.push(json!({
        "id":"m-later", "itemUid":"result",
        "location":{"space":HOME,"position":{"x":2,"y":0}},
        "schedule":{"fresh":{"remainingMs":100,"pulseSequence":0}}
    }));
    // Job selection prepares the shared population. Replace aborts the still-paid work.
    project["config"]["items"]["clock"]["production"]["lines"][0]["runtimeMs"] = json!(200);
    project["state"]["jobs"] = json!([
        {"id":"job:clock","ownerItemId":"a-clock","productionUid":"clear",
         "durationMs":200,"remainingMs":200}
    ]);
    let (config, draft) = fixture(&project);
    let next_time = draft.state.time.advance_step();
    let mut runtime = Runtime::new(
        Checkpoint {
            sequence: 0,
            state: draft.state,
        },
        "slots",
    )
    .unwrap();
    let mut identity = RuntimeIdentity::new("slot-repair");
    runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 100, &config, &mut identity)
        })
        .unwrap();
    let first = &runtime.checkpoint().state;
    assert_eq!(first.items.len(), 3);
    assert_eq!(
        (first.items[0].id.as_str(), first.items[1].id.as_str()),
        ("blocker", "m-later")
    );
    let successor = &first.items[2];
    assert_eq!(successor.id, "runtime:item:slot-repair:3");
    assert_eq!(successor.item_uid, "result");
    assert_eq!(
        successor.schedule.as_ref().unwrap()["fresh"].pulse_sequence,
        0
    );
    assert_eq!(
        owner(first, "m-later").schedule.as_ref().unwrap()["fresh"].pulse_sequence,
        1
    );
    assert_eq!(first.time, next_time, "Retired owner ran another pulse");
    assert!(
        matches!(
            runtime.events(),
            [
                GameEvent::JobAborted { job, .. },
                GameEvent::ItemRemoved { .. },
                GameEvent::ItemSpawned { .. },
            ] if job.job_id == "job:clock"
        ),
        "Unexpected committed receipts: {:?}",
        runtime.events()
    );
    let successor_id = successor.id.clone();
    runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 100, &config, &mut identity)
        })
        .unwrap();
    assert_eq!(
        owner(&runtime.checkpoint().state, &successor_id)
            .schedule
            .as_ref()
            .unwrap()["fresh"]
            .pulse_sequence,
        1
    );
}

// Only the Interval phase and issued identities survive a blocked single replacement.
#[test]
fn blocked_single_replace_pulse_keeps_the_old_owner_and_its_paid_job() {
    let mut project = source();
    project["config"]["items"]["clock"]["interval"] = json!([
        {"uid":"phase","intervalMs":100,"type":"sequence","outcome":[
            {"type":"replace","itemUid":"result"}
        ]}
    ]);
    project["state"]["items"][1]["schedule"] =
        json!({"phase":{"remainingMs":100,"pulseSequence":0}});
    // Exercise placement refusal in the Interval draft before full Runtime admission.
    project["state"]["items"][2]["location"]["position"] = json!({"x":0,"y":0});
    project["state"]["jobs"] = json!([
        {"id":"job:clock","ownerItemId":"a-clock","productionUid":"clear",
         "durationMs":100,"remainingMs":100}
    ]);
    project["state"]["items"]
        .as_array_mut()
        .unwrap()
        .retain(|item| item["id"] != "z-sleeping");
    let (config, mut draft) = fixture(&project);
    let before = draft.state.clone();
    let mut identity = RuntimeIdentity::new("blocked-leaf");

    steps(&mut draft, 1, &config, &mut identity);

    let mut expected = before.clone();
    Rc::make_mut(&mut expected.items)[0]
        .schedule
        .as_mut()
        .unwrap()
        .get_mut("phase")
        .unwrap()
        .pulse_sequence = 1;
    assert_eq!(draft.state, expected);
    assert!(draft.facts.is_empty());
    assert_eq!(identity.issue().unwrap(), "blocked-leaf:3");

    // A later append must not replace a still-valid cohort hint. The selected
    // clock's single-leaf Replace then retires both old and newly appended aliases.
    project["config"]["items"]["emitter"] = project["config"]["items"]["blocker"].clone();
    project["config"]["items"]["emitter"]["uid"] = json!("emitter");
    project["config"]["items"]["emitter"]["interval"] = json!([{
        "uid":"emit","intervalMs":100,"type":"sequence","outcome":[{
            "type":"item","subject":"item","itemUid":"blocker","placement":"drop",
            "quantity":{"min":1,"max":1}
        }]
    }]);
    let items = project["state"]["items"].as_array_mut().unwrap();
    items.retain(|item| item["id"] != "blocker");
    items[0]["id"] = json!("runtime:item:reused");
    items.push(json!({
        "id":"0-emitter","itemUid":"emitter",
        "location":{"space":HOME,"position":{"x":1,"y":0}},
        "schedule":{"emit":{"remainingMs":100,"pulseSequence":0}}
    }));
    project["state"]["jobs"][0]["ownerItemId"] = json!("runtime:item:reused");
    let (config, mut aliases) = fixture(&project);
    let mut identity = RuntimeIdentity::new("unused");
    identity.begin_replay(
        [
            "reused",
            "alias-revision",
            "successor",
            "successor-revision",
        ]
        .map(str::to_owned)
        .to_vec(),
    );
    steps(&mut aliases, 1, &config, &mut identity);
    assert!(
        aliases
            .state
            .items
            .iter()
            .all(|item| item.id != "runtime:item:reused")
    );
    assert_eq!(aliases.state.items.len(), 2);
    assert!(aliases.state.jobs.is_empty());
    assert_eq!(identity.finish_replay().consumed, 4);
}

// TS weightedClock/clockSchedule cannot establish this backend's seed wiring. Hydration and
// authored reordering must retain each UID's phase and chance stream, independently of IDs minted.
#[test]
fn restored_reordered_intervals_keep_uid_phases_and_pulse_randomness() {
    let mut source = source();
    source["config"]["counters"]
        .as_array_mut()
        .unwrap()
        .extend(["fast", "slow"].map(|uid| json!({"uid":uid,"title":uid})));
    let clock = &mut source["config"]["items"]["clock"];
    clock["conditions"] = json!([]);
    clock["counters"] = json!(
        ["fast", "slow"].map(|uid| json!({ "uid": uid, "initial": 0, "min": 0, "max": 1000 }))
    );
    clock["interval"] = json!([("fast", 250), ("slow", 300)].map(|(uid, period)| json!({
        "uid": uid, "intervalMs": period, "type": "roll",
        "roll": [{ "chance": 1, "outcome": [{ "type": "counter", "counterUid": uid, "delta": 1 }] },
            { "chance": 0.5, "outcome": [{ "type": "counter", "counterUid": uid, "delta": 0.01 }] }]
    })));
    let items = source["state"]["items"].as_array_mut().unwrap();
    items.retain(|item| item["id"] == "a-clock");
    items[0]["counters"] = json!({ "fast": { "value": 0, "min": 0, "max": 1000 }, "slow": { "value": 0, "min": 0, "max": 1000 } });
    items[0]["schedule"] = json!({ "fast": { "remainingMs": 50, "pulseSequence": 7 }, "slow": { "remainingMs": 100, "pulseSequence": 3 } });
    let (config, mut original) = fixture(&source);
    let mut identity = RuntimeIdentity::new("original");
    steps(&mut original, 8, &config, &mut identity);
    let clock = owner(&original.state, "a-clock");
    let schedule = clock.schedule.as_ref().unwrap();
    assert_eq!(
        (
            schedule["fast"].remaining_ms,
            schedule["fast"].pulse_sequence
        ),
        (250, 11)
    );
    assert_eq!(
        (
            schedule["slow"].remaining_ms,
            schedule["slow"].pulse_sequence
        ),
        (200, 6)
    );
    let restored_state: CheckpointState =
        serde_json::from_value(serde_json::to_value(&original.state).unwrap()).unwrap();
    let mut restored = RuntimeDraft::new(restored_state);
    source["config"]["items"]["clock"]["interval"]
        .as_array_mut()
        .unwrap()
        .reverse();
    let reordered = GameConfig::from_value(source["config"].clone()).unwrap();
    steps(&mut original, 20, &config, &mut identity);
    steps(
        &mut restored,
        20,
        &reordered,
        &mut RuntimeIdentity::new("restored"),
    );
    let (expected, actual) = (
        owner(&original.state, "a-clock"),
        owner(&restored.state, "a-clock"),
    );
    assert_eq!(actual.schedule, expected.schedule);
    assert_eq!(actual.counters, expected.counters);
    assert_eq!(actual.schedule.as_ref().unwrap()["fast"].pulse_sequence, 19);
    assert_eq!(actual.schedule.as_ref().unwrap()["slow"].pulse_sequence, 13);
}

// The actual TS/WASM boundary admits MAX_SAFE_INTEGER before Tick. Transient 2^53 receipts
// can vanish with their owner; a surviving receipt rejects only the complete final budget.
#[test]
fn unsafe_transient_ordinals_follow_js_increment_until_owner_retirement_or_final_admission() {
    const MAX_SAFE: u64 = 9_007_199_254_740_991;
    let mut source = source();
    source["config"]["items"]["clock"]["conditions"].as_array_mut().expect("Clock Conditions exist").push(json!({
        "uid": "retire", "title": "Retire", "root": { "type": "time", "min": 0.1125, "max": 1439.9999 }
    }));
    source["config"]["items"]["clock"]["interval"] = json!([{
        "uid": "probe", "intervalMs": 100, "type": "sequence", "outcome": [
            { "type": "counter", "counterUid": "pulses", "delta": 1 },
            { "type": "remove", "available": "retire" }
        ]
    }]);
    source["state"]["time"] = json!(0);
    let items = source["state"]["items"]
        .as_array_mut()
        .expect("Saved cohort exists");
    items.retain(|item| item["id"] == "a-clock");
    items[0]["schedule"] = json!({ "probe": { "remainingMs": 100, "pulseSequence": MAX_SAFE } });
    let (config, initial) = fixture(&source);
    assert_valid(&initial.state, &config).expect("Maximum safe ordinal is admitted before work");
    let checkpoint = Checkpoint {
        sequence: 0,
        state: initial.state,
    };
    let mut runtime =
        Runtime::new(checkpoint.clone(), "ordinal").expect("Ordinal Runtime initializes");
    let mut identity = RuntimeIdentity::new("ordinal");
    runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 300, &config, &mut identity)
        })
        .expect("Third-step retirement removes the unsafe saved receipt");
    assert_eq!(runtime.checkpoint().sequence, 1);
    assert!(runtime.checkpoint().state.items.is_empty());
    let snapshot = runtime
        .events()
        .iter()
        .find_map(|event| {
            if let GameEvent::ItemRemoved { snapshot } = event {
                Some(snapshot)
            } else {
                None
            }
        })
        .expect("Published removal retains the exact terminal Item");
    assert_eq!(
        snapshot["schedule"]["probe"]["pulseSequence"],
        json!(MAX_SAFE + 1)
    );
    assert_eq!(snapshot["counters"]["pulses"]["value"].as_f64(), Some(3.0));
    assert_eq!(
        identity
            .issue()
            .expect("Three Counter updates issued revisions"),
        "ordinal:4"
    );

    source["config"]["items"]["clock"]["interval"][0]["outcome"]
        .as_array_mut()
        .expect("Probe sequence exists")
        .pop()
        .expect("Conditional removal must be present");
    let surviving =
        GameConfig::from_value(source["config"].clone()).expect("Surviving Counter plan decodes");
    let mut runtime =
        Runtime::new(checkpoint.clone(), "ordinal").expect("Surviving Runtime initializes");
    let mut identity = RuntimeIdentity::new("surviving");
    let error = runtime
        .transact_settled(&surviving, |_, draft, _| {
            replay(draft, 300, &surviving, &mut identity)
        })
        .expect_err("Only final admission rejects a surviving unsafe phase");
    assert!(
        matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
        if result.issues == [RuntimeCheckIssue::ItemSchedule { item_id: "a-clock".into(), reason: ScheduleIssueReason::InvalidPhase }]))
    );
    assert_eq!(runtime.checkpoint(), &checkpoint);
    assert!(runtime.events().is_empty());
    assert_eq!(
        identity
            .issue()
            .expect("Failed budget cannot recycle issued revisions"),
        "surviving:4"
    );

    // Session admission must not reuse a changed COW Item's local proof. A detached
    // JSON anchor also catches a failed Tick leaking into the retained predecessor.
    let mut engine = Engine::new(
        checkpoint.clone(),
        GameConfig::from_value(source["config"].clone()).expect("Surviving Engine Config decodes"),
        "ordinal-engine",
        RuntimeIdentity::new("ordinal-engine"),
        false,
    )
    .expect("Surviving Engine initializes");
    let acknowledge = r#"{"op":"game.acknowledgeEntry","payload":{}}"#;
    let warmed = engine.apply(acknowledge);
    assert!(matches!(warmed.outcome, Outcome::Ok { .. }));
    assert!(warmed.checkpoint.state.entry_seen);
    assert_eq!(warmed.checkpoint.sequence, checkpoint.sequence + 1);
    let noop = engine.apply(acknowledge);
    assert!(matches!(noop.outcome, Outcome::Ok { .. }));
    let admitted = noop.checkpoint.clone();
    let admitted_events = noop.events.to_vec();
    let admitted_json = serde_json::to_value(&admitted).expect("Admitted predecessor serializes");
    let rejected = engine.apply(r#"{"op":"simulation.advance","payload":{"steps":3}}"#);
    assert!(
        matches!(&rejected.outcome, Outcome::Error { error } if matches!(&error.kind,
            ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
                if result.issues == [RuntimeCheckIssue::ItemSchedule { item_id: "a-clock".into(), reason: ScheduleIssueReason::InvalidPhase }])))
    );
    assert_eq!(rejected.checkpoint, &admitted);
    assert_eq!(rejected.events, admitted_events);
    assert_eq!(
        serde_json::to_value(rejected.checkpoint).expect("Rejected Engine checkpoint serializes"),
        admitted_json
    );
    let continued = engine.apply(acknowledge);
    assert!(matches!(continued.outcome, Outcome::Ok { .. }));
    assert_eq!(continued.checkpoint, &admitted);
    assert_eq!(continued.events, admitted_events);
    assert_eq!(
        serde_json::to_value(&admitted).expect("Retained predecessor serializes after rejection"),
        admitted_json
    );

    // The singleton path must clamp once and retain later consumed phases without
    // issuing another revision/fact, while an older snapshot keeps its original value.
    let mut saturating = checkpoint.clone();
    let clock = &mut Rc::make_mut(&mut saturating.state.items)[0];
    clock
        .counters
        .as_mut()
        .unwrap()
        .get_mut("pulses")
        .unwrap()
        .value = CounterNumber::from_hundredths(9_950).unwrap();
    clock
        .schedule
        .as_mut()
        .unwrap()
        .get_mut("probe")
        .unwrap()
        .pulse_sequence = 0;
    let mut runtime = Runtime::new(saturating.clone(), "saturation").unwrap();
    let mut identity = RuntimeIdentity::new("saturation");
    runtime
        .transact_settled(&surviving, |_, draft, _| {
            replay(draft, 300, &surviving, &mut identity)
        })
        .unwrap();
    let clock = owner(&runtime.checkpoint().state, "a-clock");
    assert_eq!(
        clock.counters.as_ref().unwrap()["pulses"]
            .value
            .hundredths(),
        10_000
    );
    assert_eq!(clock.revision, "revision:saturation:1");
    let receipt = &clock.schedule.as_ref().unwrap()["probe"];
    assert_eq!((receipt.remaining_ms, receipt.pulse_sequence), (100, 3));
    let [
        GameEvent::CounterChanged {
            previous, state, ..
        },
    ] = runtime.events()
    else {
        panic!("Only the first clamped pulse changes the Counter");
    };
    assert_eq!(
        (previous.value.hundredths(), state.value.hundredths()),
        (9_950, 10_000)
    );
    assert_eq!(identity.issue().unwrap(), "saturation:2");
    let pinned = owner(&saturating.state, "a-clock");
    assert_eq!(
        pinned.counters.as_ref().unwrap()["pulses"]
            .value
            .hundredths(),
        9_950
    );
    assert_eq!(pinned.schedule.as_ref().unwrap()["probe"].pulse_sequence, 0);
    assert_eq!(pinned.revision, "revision:a-clock");
}
