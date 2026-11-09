use std::collections::HashSet;
use std::rc::Rc;

use serakki_engine_experiment::counter::CounterNumber;
use serakki_engine_experiment::engine_error::{DomainError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::GameEvent;
use serakki_engine_experiment::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine_experiment::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine_experiment::game_tick::replay;
use serakki_engine_experiment::game_worker::{Engine, Outcome};
use serakki_engine_experiment::item_schedule::advance;
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_admission::assert_valid;
use serakki_engine_experiment::runtime_check_result::RuntimeCheckIssue;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serakki_engine_experiment::runtime_item::RuntimeItem;
use serakki_engine_experiment::schedule_issue::ScheduleIssueReason;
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
    let spaces = HashSet::from([HOME.to_owned()]);
    for _ in 0..count {
        let step_start = draft.state.clone();
        advance(draft, &step_start, &spaces, config, identity)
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
        owner(&draft.state, "z-sleeping"),
        owner(&original, "z-sleeping")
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
// A Rust value snapshot must select physical scope at step start, never by a later layout.
#[test]
fn step_start_scope_ages_a_moved_owner_and_excludes_newborn_and_previously_sleeping_owners() {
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
    advance(
        &mut draft,
        &step_start,
        &HashSet::from([HOME.to_owned()]),
        &config,
        &mut identity,
    )
    .unwrap();
    assert_eq!(
        owner(&draft.state, "a-clock").schedule.as_ref().unwrap()["phase"].remaining_ms,
        900
    );
    assert_eq!(
        owner(&draft.state, "z-sleeping").schedule,
        owner(&step_start, "z-sleeping").schedule
    );
    assert_eq!(owner(&draft.state, "newborn"), &newborn);
    assert!(draft.facts.is_empty());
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
    let (config, mut draft) = fixture(&project);
    let before = draft.state.clone();
    let mut identity = RuntimeIdentity::new("blocked-leaf");

    steps(&mut draft, 1, &config, &mut identity);

    let mut expected = before;
    Rc::make_mut(&mut expected.items)[1]
        .schedule
        .as_mut()
        .unwrap()
        .get_mut("phase")
        .unwrap()
        .pulse_sequence = 1;
    assert_eq!(draft.state, expected);
    assert!(draft.facts.is_empty());
    assert_eq!(identity.issue().unwrap(), "blocked-leaf:3");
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
