use std::rc::Rc;

use serakki_engine_experiment::engine_error::{DomainError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_random::SeededRandom;
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_tick::replay;
use serakki_engine_experiment::identity_order::compare;
use serakki_engine_experiment::runtime_check_result::RuntimeCheckIssue;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;
const UNICODE: &str = r#"["global","🧪"]"#;

fn config_source() -> Value {
    let fixture: Value = serde_json::from_str(include_str!("production-start.json"))
        .expect("Synthetic Tick fixture is JSON");
    let mut config = fixture["config"].clone();
    let mut space = config["spaces"][1].clone();
    space["uid"] = json!("🧪");
    space["title"] = json!("Unicode room");
    config["spaces"]
        .as_array_mut()
        .expect("Synthetic Config owns Spaces")
        .push(space);
    config
}

fn item(id: &str, item_uid: &str, space: &str, x: u64) -> Value {
    json!({ "id": id, "itemUid": item_uid,
        "location": { "space": space, "position": { "x": x, "y": 0 } } })
}

fn job(id: &str, owner: &str, line: &str, duration_ms: u64) -> Value {
    json!({ "id": id, "ownerItemId": owner, "productionUid": line,
        "durationMs": duration_ms, "remainingMs": duration_ms })
}

fn checkpoint(items: Vec<Value>, jobs: Vec<Value>, cursor: u64) -> Checkpoint {
    let mut checkpoint: Checkpoint = serde_json::from_value(json!({
        "sequence": 12,
        "state": {
            "time": 1439.9625, "entrySeen": false,
            "cheats": { "everEnabled": false, "speedUpGameplay": false },
            "currentSpace": HOME, "previousSpace": "[\"global\",\"old\"]",
            "spaceSimulationCursor": cursor,
            "spaceUidByInstance": { (HOME): "home", (REMOTE): "remote",
                (UNICODE): "🧪", "[\"global\",\"old\"]": "old" },
            "items": items, "jobs": jobs
        }
    }))
    .expect("Synthetic Tick checkpoint is admitted");
    restore_revisions(&mut checkpoint);
    checkpoint
}

fn restore_revisions(checkpoint: &mut Checkpoint) {
    for item in Rc::make_mut(&mut checkpoint.state.items) {
        item.revision = format!("revision:{}", item.id);
    }
}

fn advance(
    runtime: &mut Runtime,
    elapsed_ms: u64,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) {
    runtime
        .transact_settled(config, |_, draft, _| {
            replay(draft, elapsed_ms, config, identity)
        })
        .expect("Synthetic Tick budget has no unexpected error");
}

// TS spaceCadence/gameTime cannot establish Rust's UTF-16 hashing, saved cursor or replay grouping.
#[test]
fn background_credit_survives_hydration_without_catch_up_or_double_current_credit() {
    let mut source = config_source();
    source["items"]["tool"]["production"]["lines"][0]["runtimeMs"] = json!(100_000);
    let config = GameConfig::from_value(source).unwrap();
    let initial = checkpoint(
        vec![
            item("home", "tool", HOME, 0),
            item("remote", "tool", REMOTE, 0),
            item("unicode", "tool", UNICODE, 0),
        ],
        vec![
            job("job:home", "home", "tool-idle", 100_000),
            job("job:remote", "remote", "tool-idle", 100_000),
            job("job:unicode", "unicode", "tool-idle", 100_000),
        ],
        20,
    );
    let mut identity = RuntimeIdentity::new("tick");
    // A retained typed receipt must stay immutable after live work credit. Serialize the
    // expectation first so shared mutation cannot also change an aliased expected Job.
    let receipt = initial.state.jobs[0].clone();
    let receipt_before = serde_json::to_value(&receipt).expect("Paid Job serializes");
    let mut partial = Runtime::new(initial.clone(), "tick-seed").unwrap();
    advance(&mut partial, 100, &config, &mut identity);
    assert_eq!(
        serde_json::to_value(&receipt).expect("Retained Job serializes"),
        receipt_before
    );
    assert_eq!(f64::from(partial.checkpoint().state.time), 0.0);
    assert_eq!(partial.checkpoint().state.space_simulation_cursor, Some(21));
    assert_eq!(
        partial
            .checkpoint()
            .state
            .jobs
            .iter()
            .map(|job| job.remaining_ms)
            .collect::<Vec<_>>(),
        [99_900, 100_000, 99_900]
    );
    let saved = serde_json::to_vec(partial.checkpoint()).unwrap();
    let mut hydrated: Checkpoint = serde_json::from_slice(&saved).unwrap();
    restore_revisions(&mut hydrated);
    let mut resumed = Runtime::new(hydrated, "tick-seed").unwrap();
    advance(&mut resumed, 4900, &config, &mut identity);
    let mut grouped = Runtime::new(initial, "tick-seed").unwrap();
    advance(&mut grouped, 5000, &config, &mut identity);
    assert_eq!(resumed.checkpoint().state, grouped.checkpoint().state);
    assert_eq!(f64::from(grouped.checkpoint().state.time), 1.8375);
    assert_eq!(grouped.checkpoint().state.space_simulation_cursor, Some(20));
    assert_eq!(
        grouped
            .checkpoint()
            .state
            .jobs
            .iter()
            .map(|job| job.remaining_ms)
            .collect::<Vec<_>>(),
        [95_000, 99_900, 99_900]
    );
    let mut entered = grouped.checkpoint().clone();
    entered.state.current_space = UNICODE.into();
    let mut entered = Runtime::new(entered, "tick-seed").unwrap();
    // The current room and its own hash slot coincide: one visit earns only 100 ms.
    advance(&mut entered, 100, &config, &mut identity);
    assert_eq!(entered.checkpoint().state.jobs[2].remaining_ms, 99_800);
}

// TS jobs-boundary proves its own freeze; Rust must not re-read Available after another output.
#[test]
fn completions_keep_the_post_clock_run_while_snapshot_and_stable_order() {
    let mut source = config_source();
    for (uid, time) in [("first", 720), ("second", 900)] {
        let mut definition = source["items"]["tool"].clone();
        definition["uid"] = json!(uid);
        definition["production"] = json!({ "lines": [{
            "uid": format!("{uid}-work"), "title": uid, "input": [], "runtimeMs": 100,
            "ui": "default", "outcome": { "type": "sequence", "outcome": [{ "type": "time", "time": time }] }
        }] });
        source["items"][uid] = definition;
    }
    source["items"]["second"]["conditions"] = json!([{
        "uid": "at-midnight", "title": "At midnight", "root": { "type": "time", "min": 0, "max": 0 }
    }]);
    source["items"]["second"]["production"]["lines"][0]["runWhile"] = json!("at-midnight");
    let config = GameConfig::from_value(source).unwrap();
    let initial = checkpoint(
        vec![
            item("first", "first", HOME, 0),
            item("second", "second", HOME, 1),
        ],
        vec![
            job("job:b", "second", "second-work", 100),
            job("job:a", "first", "first-work", 100),
        ],
        0,
    );
    let mut runtime = Runtime::new(initial, "tick-seed").unwrap();
    let mut identity = RuntimeIdentity::new("tick");
    advance(&mut runtime, 100, &config, &mut identity);
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0);
    let completed: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobCompleted(job) = event {
                Some(job.job_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(completed, ["job:a", "job:b"]);
    advance(&mut runtime, 100, &config, &mut identity);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0375);
    assert_eq!(runtime.checkpoint().state.space_simulation_cursor, Some(2));
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert!(runtime.events().is_empty());

    // TS readiness reads the first live duplicate, while continuation uses the last result.
    // At midnight both are runnable: first200 credits to100, and the ready tail cannot settle it.
    // At time100 the tail's false disables the shared ID: first100 must not earn credit.
    for (duration_ms, initial_time, post_clock_time) in
        [(200, 1439.9625, 0.0), (100, 100.0, 100.0375)]
    {
        let mut duplicate = checkpoint(
            vec![
                item("first", "first", HOME, 0),
                item("second", "second", HOME, 1),
            ],
            vec![
                job("job:duplicate", "first", "first-work", duration_ms),
                job("job:duplicate", "second", "second-work", 0),
            ],
            0,
        );
        duplicate.state.time =
            serde_json::from_value(json!(initial_time)).expect("Synthetic Tick time is canonical");
        let before = serde_json::to_value(&duplicate).expect("Malformed predecessor serializes");
        let mut duplicate_runtime = Runtime::new(duplicate, "first-live")
            .expect("Standalone Runtime preserves input for canonical admission");
        let error = duplicate_runtime
            .transact_settled(&config, |_, draft, random| {
                replay(draft, 100, &config, &mut identity)?;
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
                Ok(random.next_u64())
            })
            .expect_err("Final admission rejects duplicate paid identities");
        assert!(matches!(&error.kind, ErrorKind::Domain(domain)
            if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
                if result.issues == [RuntimeCheckIssue::DuplicateJobId { job_id: "job:duplicate".into() }])));
        assert_eq!(
            serde_json::to_value(duplicate_runtime.checkpoint())
                .expect("Rejected Runtime serializes"),
            before
        );
        assert!(duplicate_runtime.events().is_empty());
        let draw = duplicate_runtime
            .transact(&config, |_, draft, random| {
                std::rc::Rc::make_mut(&mut draft.state.jobs).clear();
                Ok(random.next_u64())
            })
            .expect("Removing malformed work permits an ordinary follow-up");
        assert_eq!(draw, SeededRandom::new("first-live").next_u64());
    }
}

// The same native comparator must order both paid Job identities and Interval owners.
// Astral-before-BMP distinguishes UTF-16 order from Rust UTF-8 order; input is reversed.
#[test]
fn jobs_and_intervals_use_exact_utf16_identity_order_without_locale_admission() {
    let ids = [
        "A", "a", "a0", "a10", "a2", "chair", "desk", "e\u{301}", "é", "𐀀", "🧪", "\u{e000}",
    ];
    assert_eq!(compare("é", "é"), std::cmp::Ordering::Equal);
    let mut source = config_source();
    source["spaces"][0]["width"] = json!(ids.len());
    source["items"]["tool"]["production"]["lines"][0]["runtimeMs"] = json!(100);
    source["counters"]
        .as_array_mut()
        .unwrap()
        .push(json!({"uid":"marker","title":"Marker"}));
    source["items"]["tool"]["counters"] = json!([{
        "uid": "marker", "initial": 0, "min": 0, "max": 1
    }]);
    source["items"]["tool"]["interval"] = json!([{
        "uid": "pulse", "intervalMs": 100, "type": "sequence", "outcome": [
            { "type": "counter", "counterUid": "marker", "delta": 1 }
        ]
    }]);
    let config = GameConfig::from_value(source).expect("Unicode ordering Config decodes");
    let items = ids
        .iter()
        .rev()
        .zip(0_u64..)
        .map(|(id, x)| {
            let mut current = item(id, "tool", HOME, x);
            current["counters"] = json!({ "marker": { "value": 0, "min": 0, "max": 1 } });
            current["schedule"] = json!({ "pulse": { "remainingMs": 100, "pulseSequence": 0 } });
            current
        })
        .collect();
    let jobs = ids
        .iter()
        .rev()
        .map(|id| job(&format!("job:{id}"), id, "tool-idle", 100))
        .collect();
    let mut runtime = Runtime::new(checkpoint(items, jobs, 0), "unicode-order")
        .expect("Unicode ordering Runtime initializes");
    let mut identity = RuntimeIdentity::new("unicode-order");
    advance(&mut runtime, 100, &config, &mut identity);
    let completed: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobCompleted(job) = event {
                Some(job.job_id.clone())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(completed, ids.map(|id| format!("job:{id}")));
    let pulses: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::CounterChanged { item_id, .. } = event {
                Some(item_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(pulses, ids);
    assert!(runtime.checkpoint().state.jobs.is_empty());
}

// A later background output may invalidate only the complete final candidate. Its refusal
// must discard earlier completions, clocks, cursor and facts from the same replay budget.
#[test]
fn a_later_invalid_background_outcome_rejects_the_whole_replay_budget() {
    let mut source = config_source();
    source["spaces"][1]["width"] = json!(2);
    source["items"]["tool"]["production"]["lines"][0]["runtimeMs"] = json!(100);
    let mut invalid = source["items"]["tool"].clone();
    invalid["uid"] = json!("invalid");
    invalid["production"]["lines"][0]["uid"] = json!("invalid-work");
    invalid["production"]["lines"][0]["outcome"] = json!({ "type": "sequence", "outcome": [
        { "type": "playlist", "playlistUid": "missing" }
    ] });
    source["items"]["invalid"] = invalid;
    let config = GameConfig::from_value(source).unwrap();
    let initial = checkpoint(
        vec![
            item("home", "tool", HOME, 0),
            item("remote", "tool", REMOTE, 0),
            item("peer", "invalid", REMOTE, 1),
        ],
        vec![
            job("job:home", "home", "tool-idle", 100),
            job("job:chair", "remote", "tool-idle", 100),
            job("job:desk", "peer", "invalid-work", 100),
        ],
        17,
    );
    let before = serde_json::to_value(&initial).expect("The detached predecessor serializes");
    let mut runtime = Runtime::new(initial.clone(), "tick-seed").unwrap();
    let mut identity = RuntimeIdentity::new("tick");
    let error = runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 200, &config, &mut identity)?;
            assert_eq!(f64::from(draft.state.time), 0.0375);
            assert_eq!(draft.state.space_simulation_cursor, Some(19));
            assert!(draft.state.jobs.is_empty());
            assert_eq!(draft.state.current_playlist_uid.as_deref(), Some("missing"));
            let completed: Vec<_> = draft
                .facts
                .iter()
                .filter_map(|fact| {
                    if let EngineFact::Event(GameEvent::JobCompleted(job)) = fact {
                        Some(job.job_id.as_str())
                    } else {
                        None
                    }
                })
                .collect();
            assert_eq!(completed, ["job:home", "job:chair", "job:desk"]);
            Ok(())
        })
        .unwrap_err();
    assert!(matches!(&error.kind, ErrorKind::Domain(domain)
        if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
            if result.issues == [RuntimeCheckIssue::CurrentPlaylistMissing { playlist_uid: "missing".into() }])));
    assert_eq!(
        serde_json::to_value(runtime.checkpoint()).expect("Rejected Runtime serializes"),
        before
    );
    assert!(runtime.events().is_empty());
}
