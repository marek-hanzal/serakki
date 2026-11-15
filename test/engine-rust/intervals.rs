use std::rc::Rc;

use serakki_engine::counter::CounterNumber;
use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_random::WorldRandom;
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::game_tick::replay;
use serakki_engine::item_schedule::advance;
use serakki_engine::production_job::start_line;
use serakki_engine::runtime_admission::assert_valid;
use serakki_engine::runtime_check_result::RuntimeCheckIssue;
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serakki_engine::runtime_item::RuntimeItem;
use serakki_engine::schedule_issue::ScheduleIssueReason;
use serde_json::{Value, json};
#[path = "fixture.rs"]
mod fixture;
const HOME: u64 = 1;
const REMOTE: u64 = 2;
fn source() -> Value {
    serde_json::from_str(include_str!("intervals.json"))
        .expect("Synthetic Interval fixture is valid JSON")
}
fn fixture(source: &Value) -> (GameConfig, Checkpoint) {
    (
        GameConfig::from_value(fixture::core(source["config"].clone()))
            .expect("Interval Config and numeric checkpoint decode"),
        serde_json::from_value(source["checkpoint"].clone())
            .expect("Interval Config and numeric checkpoint decode"),
    )
}
fn owner(state: &CheckpointState, id: u64) -> &RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Captured Interval owner remains live")
}
fn steps(
    draft: &mut RuntimeDraft,
    count: usize,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
    random: &mut WorldRandom,
) {
    for _ in 0..count {
        let start = draft.state.clone();
        advance(draft, &start, config, identity, random).expect("Synthetic Interval step settles");
    }
}

// Blocked output consumes its clock while the output itself remains atomic.
#[test]
fn blocked_and_unavailable_pulses_consume_phase_without_output_or_revision() {
    let (config, initial) = fixture(&source());
    let mut cursor = initial.identity_cursor;
    let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
    let mut random = WorldRandom::new(initial.random).unwrap();
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let original = draft.state.clone();
    steps(&mut draft, 1, &config, &mut identity, &mut random);
    let clock = owner(&draft.state, 3);
    let schedule = clock.schedule.as_ref().unwrap();
    assert_eq!(
        (
            schedule[&8].remaining_ms,
            schedule[&9].remaining_ms,
            schedule[&10].remaining_ms
        ),
        (200, 100, 900)
    );
    assert_eq!(clock.revision, owner(&original, 3).revision);
    assert_eq!(clock.counters, owner(&original, 3).counters);
    assert_eq!(draft.state.time, original.time);
    assert_eq!(
        owner(&draft.state, 7).schedule.as_ref().unwrap()[&10].remaining_ms,
        900
    );
    assert_eq!(draft.state.items.len(), original.items.len());
    assert!(draft.facts.is_empty());
    assert!(draft.state.jobs.is_empty());
    let clock = Rc::make_mut(&mut draft.state.items)
        .iter_mut()
        .find(|item| item.id == 3)
        .unwrap();
    clock.counters.as_mut().unwrap().get_mut(&1).unwrap().value =
        CounterNumber::from_hundredths(100).unwrap();
    clock.revision = identity.issue().unwrap();
    steps(&mut draft, 1, &config, &mut identity, &mut random);
    let clock = owner(&draft.state, 3);
    assert_eq!(clock.counters.as_ref().unwrap()[&1].value.hundredths(), 300);
    assert_eq!(
        (
            clock.schedule.as_ref().unwrap()[&8].remaining_ms,
            clock.schedule.as_ref().unwrap()[&9].remaining_ms
        ),
        (100, 100)
    );
    assert_eq!(draft.facts.len(), 1);
    let clock = Rc::make_mut(&mut draft.state.items)
        .iter_mut()
        .find(|item| item.id == 3)
        .unwrap();
    clock.counters.as_mut().unwrap().get_mut(&1).unwrap().value =
        CounterNumber::from_hundredths(0).unwrap();
    start_line(&mut draft, &3, &11, &config, &mut identity).unwrap();
    steps(&mut draft, 1, &config, &mut identity, &mut random);
    assert_eq!(
        owner(&draft.state, 3).counters.as_ref().unwrap()[&1]
            .value
            .hundredths(),
        300
    );
    assert_eq!(
        owner(&draft.state, 3).schedule.as_ref().unwrap()[&8].remaining_ms,
        250
    );
    assert_eq!(draft.state.jobs.len(), 1);
    assert_eq!(draft.state.jobs[0].remaining_ms, 100);
    let newborns: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.item_uid == 13)
        .collect();
    assert_eq!(newborns.len(), 2);
    for item in newborns {
        assert_eq!(item.schedule.as_ref().unwrap()[&14].remaining_ms, 100);
    }
}

// Movement preserves an existing receipt's credit. Fresh and replaced receipt objects
// cannot inherit it, even if an unpublished direct caller deliberately reuses an ID.
#[test]
fn step_start_cohort_ages_moved_owners_in_all_rooms_and_excludes_newborns() {
    let mut project = source();
    project["config"]["items"]["13"]["interval"][0]["intervalMs"] = json!(150);
    let (config, initial) = fixture(&project);
    let mut draft = RuntimeDraft::new(initial.state);
    let boundary = draft.state.clone();
    for item in Rc::make_mut(&mut draft.state.items) {
        match item.id {
            3 => item.location.space = REMOTE,
            7 => item.location.space = HOME,
            _ => {}
        }
    }
    let newborn:RuntimeItem=serde_json::from_value(json!({"id":9,"revision":10,"itemUid":13,"location":{"space":HOME,"position":{"x":2,"y":0}},"schedule":{"14":{"remainingMs":100}}})).unwrap();
    Rc::make_mut(&mut draft.state.items).push(newborn.clone());
    let mut cursor = 10;
    let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
    let mut random = WorldRandom::new([1, 2, 3, 4]).unwrap();
    advance(&mut draft, &boundary, &config, &mut identity, &mut random).unwrap();
    assert_eq!(
        owner(&draft.state, 3).schedule.as_ref().unwrap()[&10].remaining_ms,
        900
    );
    assert_eq!(
        owner(&draft.state, 7).schedule.as_ref().unwrap()[&10].remaining_ms,
        900
    );
    assert_eq!(owner(&draft.state, 9), &newborn);
    assert!(draft.facts.is_empty());
    let mut reused = RuntimeDraft::new(draft.state.clone());
    reused.state.items = vec![newborn.clone()].into();
    let boundary = reused.state.clone();
    let mut successor = newborn.clone();
    successor.schedule = Some(serde_json::from_value(json!({"14":{"remainingMs":100}})).unwrap());
    successor.revision = identity.issue().unwrap();
    assert_eq!(successor.schedule, newborn.schedule);
    Rc::make_mut(&mut reused.state.items)[0] = successor.clone();
    advance(&mut reused, &boundary, &config, &mut identity, &mut random).unwrap();
    assert_eq!(reused.state.items[0], successor);
    assert!(reused.facts.is_empty());
    // A non-period-aligned phase makes next-step credit observable without ordinal metadata.
    Rc::make_mut(&mut reused.state.items)[0]
        .schedule
        .as_mut()
        .unwrap()
        .get_mut(&14)
        .unwrap()
        .remaining_ms = 50;
    steps(&mut reused, 1, &config, &mut identity, &mut random);
    assert_eq!(
        reused.state.items[0].schedule.as_ref().unwrap()[&14].remaining_ms,
        100
    );
}

// Replacement shifts later live ordinals; the successor waits until the next inner step.
#[test]
fn replacement_during_interval_replay_keeps_later_owners_and_defers_the_successor() {
    let mut project = source();
    project["config"]["items"]["13"]["interval"][0]["intervalMs"] = json!(150);
    project["config"]["items"]["6"]["interval"] = json!([
        {"uid":8,"intervalMs":250,"type":"sequence","outcome":[{"type":"replace","itemUid":13},{"type":"item","subject":"item","placement":"drop","itemUid":13,"quantity":{"min":1,"max":1}}]},
        {"uid":9,"intervalMs":100,"type":"sequence","outcome":[{"type":"replace","itemUid":13}]},
        {"uid":10,"intervalMs":1000,"type":"sequence","outcome":[{"type":"time","time":100}]}
    ]);
    let items = project["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap();
    items.retain(|item| item["id"] != 7);
    items.iter_mut().find(|item| item["id"] == 3).unwrap()["schedule"]["10"]["remainingMs"] =
        json!(100);
    items.push(json!({"id":9,"revision":10,"itemUid":13,"location":{"space":HOME,"position":{"x":2,"y":0}},"schedule":{"14":{"remainingMs":50}}}));
    project["config"]["items"]["6"]["production"]["lines"][0]["runtimeMs"] = json!(200);
    project["checkpoint"]["state"]["jobs"] =
        json!([{"id":11,"ownerItemId":3,"productionUid":11,"durationMs":200,"remainingMs":200}]);
    project["checkpoint"]["identityCursor"] = json!(11);
    let (config, initial) = fixture(&project);
    let next_time = initial.state.time.advance_step();
    let mut runtime = Runtime::new(initial).unwrap();
    runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 100, &config, identity, random)
        })
        .unwrap();
    let first = &runtime.checkpoint().state;
    assert_eq!(first.items.len(), 3);
    assert_eq!((first.items[0].id, first.items[1].id), (5, 9));
    let successor = &first.items[2];
    assert_eq!(successor.item_uid, 13);
    assert_eq!(successor.schedule.as_ref().unwrap()[&14].remaining_ms, 150);
    assert_eq!(
        owner(first, 9).schedule.as_ref().unwrap()[&14].remaining_ms,
        100
    );
    assert_eq!(first.time, next_time, "Retired owner ran another pulse");
    assert!(
        matches!(runtime.events(),[GameEvent::JobAborted{job,..},GameEvent::ItemRemoved{..},GameEvent::ItemSpawned{..}]if job.job_id==11)
    );
    let successor_id = successor.id;
    runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 100, &config, identity, random)
        })
        .unwrap();
    assert_eq!(
        owner(&runtime.checkpoint().state, successor_id)
            .schedule
            .as_ref()
            .unwrap()[&14]
            .remaining_ms,
        50
    );
}

// The direct Interval owner must keep an occupied replacement atomic before final admission.
#[test]
fn blocked_single_replace_pulse_keeps_the_old_owner_and_its_paid_job() {
    let mut project = source();
    project["config"]["items"]["6"]["interval"] = json!([{"uid":10,"intervalMs":100,"type":"sequence","outcome":[{"type":"replace","itemUid":13}]}]);
    let items = project["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap();
    items.retain(|item| item["id"] != 7);
    items.iter_mut().find(|item| item["id"] == 3).unwrap()["schedule"] =
        json!({"10":{"remainingMs":100}});
    items.iter_mut().find(|item| item["id"] == 5).unwrap()["location"]["position"] =
        json!({"x":0,"y":0});
    project["checkpoint"]["state"]["jobs"] =
        json!([{"id":9,"ownerItemId":3,"productionUid":11,"durationMs":100,"remainingMs":100}]);
    let (config, initial) = fixture(&project);
    let mut draft = RuntimeDraft::new(initial.state);
    let before = draft.state.clone();
    let mut cursor = 9;
    let mut random = WorldRandom::new(initial.random).unwrap();
    steps(
        &mut draft,
        1,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut random,
    );
    assert_eq!(draft.state, before);
    assert!(draft.facts.is_empty());
    assert_eq!(cursor, 11);
}

// The persisted world RNG and each UID's remainder resume together. Authored table order
// is intentionally part of the new random contract, so restore uses the same Config order.
#[test]
fn restored_intervals_keep_uid_phases_and_the_world_random_stream() {
    let mut source = source();
    source["config"]["counters"]
        .as_array_mut()
        .unwrap()
        .extend([json!({"uid":100}), json!({"uid":101})]);
    let clock = &mut source["config"]["items"]["6"];
    clock["conditions"] = json!([]);
    clock["counters"] = json!([{"uid":100,"initial":0,"min":0,"max":1000},{"uid":101,"initial":0,"min":0,"max":1000}]);
    clock["interval"]=json!([(102,100,250),(103,101,300)].map(|(uid,counter,period)|json!({"uid":uid,"intervalMs":period,"type":"roll","roll":[{"chance":1,"outcome":[{"type":"counter","counterUid":counter,"delta":1}]},{"chance":0.5,"outcome":[{"type":"counter","counterUid":counter,"delta":0.01}]}]})));
    let items = source["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap();
    items.retain(|item| item["id"] == 3);
    items[0]["counters"] =
        json!({"100":{"value":0,"min":0,"max":1000},"101":{"value":0,"min":0,"max":1000}});
    items[0]["schedule"] = json!({"102":{"remainingMs":50},"103":{"remainingMs":100}});
    let (config, initial) = fixture(&source);
    let mut original = Runtime::new(initial).unwrap();
    original
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 800, &config, identity, random)
        })
        .unwrap();
    let clock = owner(&original.checkpoint().state, 3);
    assert_eq!(
        (
            clock.schedule.as_ref().unwrap()[&102].remaining_ms,
            clock.schedule.as_ref().unwrap()[&103].remaining_ms
        ),
        (250, 200)
    );
    let restored: Checkpoint =
        serde_json::from_slice(&serde_json::to_vec(original.checkpoint()).unwrap()).unwrap();
    let mut restored = Runtime::new(restored).unwrap();
    for runtime in [&mut original, &mut restored] {
        runtime
            .transact_settled(&config, |_, draft, random, identity| {
                replay(draft, 2000, &config, identity, random)
            })
            .unwrap();
    }
    assert_eq!(restored.checkpoint(), original.checkpoint());
    assert_eq!(restored.events(), original.events());
}

// Saturation changes the Counter once while every subsequent pulse still advances its
// receipt. Changed COW schedules must not bypass local admission under an admitted session.
#[test]
fn saturating_pulses_preserve_receipts_and_pinned_predecessor_without_extra_revisions() {
    let mut source = source();
    source["config"]["items"]["6"]["interval"] = json!([{"uid":10,"intervalMs":100,"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":1}]}]);
    let items = source["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap();
    items.retain(|item| item["id"] == 3);
    items[0]["schedule"] = json!({"10":{"remainingMs":100}});
    items[0]["counters"]["1"]["value"] = json!(99.5);
    let (config, initial) = fixture(&source);
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 300, &config, identity, random)
        })
        .unwrap();
    let clock = owner(&runtime.checkpoint().state, 3);
    assert_eq!(
        clock.counters.as_ref().unwrap()[&1].value.hundredths(),
        10_000
    );
    assert_eq!(clock.revision, 9);
    assert_eq!(clock.schedule.as_ref().unwrap()[&10].remaining_ms, 100);
    assert_eq!(runtime.checkpoint().identity_cursor, 9);
    assert!(matches!(
        runtime.events(),
        [GameEvent::CounterChanged { .. }]
    ));
    assert_eq!(
        owner(&initial.state, 3).counters.as_ref().unwrap()[&1]
            .value
            .hundredths(),
        9950
    );
    assert_eq!(owner(&initial.state, 3).revision, 4);
    let mut invalid = RuntimeDraft::new(runtime.checkpoint().state.clone());
    Rc::make_mut(&mut invalid.state.items)[0]
        .schedule
        .as_mut()
        .unwrap()
        .get_mut(&10)
        .unwrap()
        .remaining_ms = 0;
    let error = assert_valid(&invalid.state, &config).unwrap_err();
    assert!(
        matches!(error.kind,ErrorKind::Domain(domain)if matches!(domain.as_ref(),DomainError::RuntimeInvalid{result}if result.issues==[RuntimeCheckIssue::ItemSchedule{item_id:3,reason:ScheduleIssueReason::InvalidPhase}]))
    );
}
