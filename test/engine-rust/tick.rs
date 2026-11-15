use std::rc::Rc;

use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::Checkpoint;
use serakki_engine::game_runtime::Runtime;
use serakki_engine::game_tick::replay;
use serakki_engine::runtime_check_result::RuntimeCheckIssue;
use serde_json::{Value, json};
#[path = "fixture.rs"]
mod fixture;

const HOME: u64 = 1;
const REMOTE: u64 = 2;
const THIRD: u64 = 3;
fn config_source() -> Value {
    let fixture: Value = serde_json::from_str(include_str!("production-start.json"))
        .expect("Synthetic Tick Config owns the authored Space array");
    let mut config = fixture["config"].clone();
    let mut space = config["spaces"][1].clone();
    space["uid"] = json!(100);
    config["spaces"]
        .as_array_mut()
        .expect("Synthetic Tick Config owns the authored Space array")
        .push(space);
    config
}
fn item(id: u64, item_uid: u32, space: u64, x: u64) -> Value {
    json!({"id":id,"revision":id+1,"itemUid":item_uid,"location":{"space":space,"position":{"x":x,"y":0}}})
}
fn job(id: u64, owner: u64, line: u32, duration_ms: u64) -> Value {
    json!({"id":id,"ownerItemId":owner,"productionUid":line,"durationMs":duration_ms,"remainingMs":duration_ms})
}
fn checkpoint(items: Vec<Value>, jobs: Vec<Value>) -> Checkpoint {
    serde_json::from_value(json!({"sequence":12,"identityCursor":2_000_000,"random":[1,2,3,4],"state":{
        "time":1439.9625,"entrySeen":false,"cheats":{"everEnabled":false,"speedUpGameplay":false},
        "currentSpace":HOME,"previousSpace":4,"spaces":[
            {"id":HOME,"ownerId":0,"creatingDef":7,"activeDef":7},
            {"id":REMOTE,"ownerId":0,"creatingDef":8,"activeDef":8},
            {"id":THIRD,"ownerId":0,"creatingDef":100,"activeDef":100},
            {"id":4,"ownerId":0,"creatingDef":10,"activeDef":10}
        ],"items":items,"jobs":jobs
    }})).expect("Current numeric Tick checkpoint decodes")
}
fn advance(runtime: &mut Runtime, elapsed_ms: u64, config: &GameConfig) {
    runtime
        .transact_settled(config, |_, draft, random, identity| {
            replay(draft, elapsed_ms, config, identity, random)
        })
        .expect("Synthetic fixed-step budget settles");
}

// Retained native receipts and replay grouping must preserve all initialized-room credit.
#[test]
fn every_room_earns_one_quantum_across_hydration_grouping_and_navigation() {
    let mut source = config_source();
    source["items"]["21"]["production"]["lines"][0]["runtimeMs"] = json!(100_000);
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    let initial = checkpoint(
        vec![
            item(10, 21, HOME, 0),
            item(20, 21, REMOTE, 0),
            item(30, 21, THIRD, 0),
        ],
        vec![
            job(101, 10, 22, 100_000),
            job(102, 20, 22, 100_000),
            job(103, 30, 22, 100_000),
        ],
    );
    let receipt = initial.state.jobs[0].clone();
    let receipt_before = serde_json::to_value(&receipt).unwrap();
    let mut partial = Runtime::new(initial.clone()).unwrap();
    advance(&mut partial, 100, &config);
    assert_eq!(serde_json::to_value(&receipt).unwrap(), receipt_before);
    assert_eq!(f64::from(partial.checkpoint().state.time), 0.0);
    assert_eq!(
        partial
            .checkpoint()
            .state
            .jobs
            .iter()
            .map(|job| job.remaining_ms)
            .collect::<Vec<_>>(),
        [99_900; 3]
    );
    let hydrated: Checkpoint =
        serde_json::from_slice(&serde_json::to_vec(partial.checkpoint()).unwrap()).unwrap();
    let mut resumed = Runtime::new(hydrated).unwrap();
    advance(&mut resumed, 4900, &config);
    let mut grouped = Runtime::new(initial).unwrap();
    advance(&mut grouped, 5000, &config);
    assert_eq!(resumed.checkpoint().state, grouped.checkpoint().state);
    assert_eq!(resumed.checkpoint().random, grouped.checkpoint().random);
    assert_eq!(
        resumed.checkpoint().identity_cursor,
        grouped.checkpoint().identity_cursor
    );
    assert_eq!(f64::from(grouped.checkpoint().state.time), 1.8375);
    assert_eq!(
        grouped
            .checkpoint()
            .state
            .jobs
            .iter()
            .map(|job| job.remaining_ms)
            .collect::<Vec<_>>(),
        [95_000; 3]
    );
    let mut entered = grouped.checkpoint().clone();
    entered.state.current_space = THIRD;
    let mut entered = Runtime::new(entered).unwrap();
    advance(&mut entered, 100, &config);
    assert_eq!(entered.checkpoint().state.jobs[2].remaining_ms, 94_900);
}

// Every continuation gate reads the post-clock snapshot before an earlier completion mutates it.
#[test]
fn completions_keep_the_post_clock_run_while_snapshot_and_stable_order() {
    let mut source = config_source();
    for (uid, line, time) in [(101, 103, 720), (102, 104, 900)] {
        let mut definition = source["items"]["21"].clone();
        definition["uid"] = json!(uid);
        definition["production"] = json!({"lines":[{"uid":line,"input":[],"runtimeMs":100,"ui":"default","outcome":{"type":"sequence","outcome":[{"type":"time","time":time}]}}]});
        source["items"][uid.to_string()] = definition;
    }
    source["items"]["102"]["conditions"] =
        json!([{"uid":105,"root":{"type":"time","min":0,"max":0}}]);
    source["items"]["102"]["production"]["lines"][0]["runWhile"] = json!(105);
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    let initial = checkpoint(
        vec![item(10, 101, HOME, 0), item(20, 102, HOME, 1)],
        vec![job(102, 20, 104, 100), job(101, 10, 103, 100)],
    );
    let mut runtime = Runtime::new(initial).unwrap();
    advance(&mut runtime, 100, &config);
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0);
    let completed: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobCompleted(job) = event {
                Some(job.job_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(completed, [101, 102]);
    advance(&mut runtime, 100, &config);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0375);
    assert!(runtime.events().is_empty());

    // Duplicate-ID temporal policy is exercised only in an unpublished direct draft.
    // The numeric checkpoint admission rejects such aliases before they can become a session.
    for (duration_ms, initial_time, post_clock_time) in
        [(200, 1439.9625, 0.0), (100, 100.0, 100.0375)]
    {
        let mut original = checkpoint(
            vec![item(10, 101, HOME, 0), item(20, 102, HOME, 1)],
            vec![job(101, 10, 103, duration_ms), job(102, 20, 104, 100)],
        );
        original.state.time = serde_json::from_value(json!(initial_time)).unwrap();
        let mut runtime = Runtime::new(original.clone()).unwrap();
        let error = runtime
            .transact_settled(&config, |_, draft, random, identity| {
                let jobs = Rc::make_mut(&mut draft.state.jobs);
                jobs[1].id = 101;
                jobs[1].remaining_ms = 0;
                replay(draft, 100, &config, identity, random)?;
                assert_eq!(f64::from(draft.state.time), post_clock_time);
                assert_eq!(
                    draft
                        .state
                        .jobs
                        .iter()
                        .map(|job| job.remaining_ms)
                        .collect::<Vec<_>>(),
                    [100, 0]
                );
                assert!(draft.facts.is_empty());
                Ok(random.next_u32())
            })
            .unwrap_err();
        assert!(matches!(error.kind, ErrorKind::InvalidRuntime));
        assert_eq!(runtime.checkpoint(), &original);
        assert!(runtime.events().is_empty());
        let draw = runtime
            .transact(&config, |_, draft, random, _| {
                Rc::make_mut(&mut draft.state.jobs).clear();
                Ok(random.next_u32())
            })
            .unwrap();
        assert_eq!(draw, 11_520);
    }
}

// Numeric order must not regress to textual/locale sorting in either autonomous cohort.
#[test]
fn jobs_and_intervals_use_ascending_numeric_identity_order() {
    let ids = [10, 20, 100, 1000];
    let job_ids = [2000, 10_000, 3000, 4000];
    let mut source = config_source();
    source["spaces"][0]["width"] = json!(ids.len());
    source["items"]["21"]["production"]["lines"][0]["runtimeMs"] = json!(100);
    source["counters"]
        .as_array_mut()
        .unwrap()
        .push(json!({"uid":101}));
    source["items"]["21"]["counters"] = json!([{"uid":101,"initial":0,"min":0,"max":1}]);
    source["items"]["21"]["interval"] = json!([{"uid":102,"intervalMs":100,"type":"sequence","outcome":[{"type":"counter","counterUid":101,"delta":1}]}]);
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    let items = ids
        .iter()
        .rev()
        .zip(0_u64..)
        .map(|(id, x)| {
            let mut current = item(*id, 21, HOME, x);
            current["counters"] = json!({"101":{"value":0,"min":0,"max":1}});
            current["schedule"] = json!({"102":{"remainingMs":100}});
            current
        })
        .collect();
    let jobs = ids
        .iter()
        .zip(job_ids)
        .rev()
        .map(|(id, job_id)| job(job_id, *id, 22, 100))
        .collect();
    let mut runtime = Runtime::new(checkpoint(items, jobs)).unwrap();
    advance(&mut runtime, 100, &config);
    let completed: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobCompleted(job) = event {
                Some(job.job_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(completed, [2000, 3000, 4000, 10_000]);
    let pulses: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::CounterChanged { item_id, .. } = event {
                Some(*item_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(pulses, ids);
    assert!(runtime.checkpoint().state.jobs.is_empty());
}

// A later offscreen failure discards the whole multi-step write, including earlier facts.
#[test]
fn a_later_invalid_offscreen_outcome_rejects_the_whole_replay_budget() {
    let mut source = config_source();
    source["spaces"][1]["width"] = json!(2);
    source["items"]["21"]["production"]["lines"][0]["runtimeMs"] = json!(100);
    let mut invalid = source["items"]["21"].clone();
    invalid["uid"] = json!(101);
    invalid["production"]["lines"][0]["uid"] = json!(102);
    invalid["production"]["lines"][0]["outcome"] =
        json!({"type":"sequence","outcome":[{"type":"playlist","playlistUid":999}]});
    source["items"]["101"] = invalid;
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    let initial = checkpoint(
        vec![
            item(10, 21, HOME, 0),
            item(20, 21, REMOTE, 0),
            item(30, 101, REMOTE, 1),
        ],
        vec![
            job(103, 10, 22, 100),
            job(101, 20, 22, 100),
            job(102, 30, 102, 100),
        ],
    );
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    let error = runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 200, &config, identity, random)?;
            assert_eq!(f64::from(draft.state.time), 0.0375);
            assert!(draft.state.jobs.is_empty());
            assert_eq!(draft.state.current_playlist_uid, Some(999));
            let completed: Vec<_> = draft
                .facts
                .iter()
                .filter_map(|fact| {
                    if let EngineFact::Event(GameEvent::JobCompleted(job)) = fact {
                        Some(job.job_id)
                    } else {
                        None
                    }
                })
                .collect();
            assert_eq!(completed, [101, 102, 103]);
            Ok(())
        })
        .unwrap_err();
    assert!(
        matches!(&error.kind,ErrorKind::Domain(domain)if matches!(domain.as_ref(),DomainError::RuntimeInvalid{result}if result.issues==[RuntimeCheckIssue::CurrentPlaylistMissing{playlist_uid:999}]))
    );
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
}
