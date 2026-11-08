use serakki_engine_experiment::engine_error::ErrorKind;
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_tick::replay;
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
        "location": { "scope": "board", "space": space, "position": { "x": x, "y": 0 } } })
}

fn job(id: &str, owner: &str, line: &str, duration_ms: u64) -> Value {
    json!({ "id": id, "ownerItemId": owner, "productionUid": line,
        "durationMs": duration_ms, "remainingMs": duration_ms })
}

fn checkpoint(items: Vec<Value>, jobs: Vec<Value>, cursor: u64) -> Checkpoint {
    let mut checkpoint: Checkpoint = serde_json::from_value(json!({
        "sequence": 12,
        "state": {
            "time": 1439.9625, "simpleMode": false, "entrySeen": false,
            "cheats": { "enabled": false, "everEnabled": false, "speedUpGameplay": false },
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
    for item in &mut checkpoint.state.items {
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
        .transact_settled(|_, draft, _| replay(draft, elapsed_ms, config, identity))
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
    let mut identity = RuntimeIdentity::new("tick").with_ordering_locale("en-US");
    let mut partial = Runtime::new(initial.clone(), "tick-seed").unwrap();
    advance(&mut partial, 100, &config, &mut identity);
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
fn completions_keep_the_post_clock_available_snapshot_and_stable_order() {
    let mut source = config_source();
    for (uid, time) in [("first", 720), ("second", 900)] {
        let mut definition = source["items"]["tool"].clone();
        definition["uid"] = json!(uid);
        definition["production"] = json!({ "defaultLineUid": format!("{uid}-work"), "lines": [{
            "uid": format!("{uid}-work"), "title": uid, "input": [], "runtimeMs": 100,
            "ui": "default", "outcome": { "type": "sequence", "outcome": [{ "type": "time", "time": time }] }
        }] });
        source["items"][uid] = definition;
    }
    source["items"]["second"]["conditions"] = json!([{
        "uid": "at-midnight", "title": "At midnight", "root": { "type": "time", "min": 0, "max": 0 }
    }]);
    source["items"]["second"]["production"]["lines"][0]["available"] = json!("at-midnight");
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
    let mut identity = RuntimeIdentity::new("tick").with_ordering_locale("en-US");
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
}

// A native host cannot claim TS order without binding its actual reference locale. Czech
// contractions reverse this ASCII pair, so unproven native order must publish no Tick work.
#[test]
fn native_ordering_rejects_unbound_and_czech_reference_locales_atomically() {
    let config = GameConfig::from_value(config_source()).unwrap();
    let initial = checkpoint(
        vec![
            item("chair", "tool", HOME, 0),
            item("desk", "tool", HOME, 1),
        ],
        vec![
            job("job:chair", "chair", "tool-idle", 1000),
            job("job:desk", "desk", "tool-idle", 1000),
        ],
        0,
    );
    for mut identity in [
        RuntimeIdentity::new("unbound"),
        RuntimeIdentity::new("czech").with_ordering_locale("cs-CZ"),
    ] {
        let mut runtime = Runtime::new(initial.clone(), "native-locale").unwrap();
        let error = runtime
            .transact_settled(|_, draft, _| replay(draft, 100, &config, &mut identity))
            .unwrap_err();
        assert_eq!(error.kind, ErrorKind::UnsupportedOperation);
        assert_eq!(runtime.checkpoint(), &initial);
        assert!(runtime.events().is_empty());
    }
}

// A later selected unported Condition must reject prior Job completion, clock and cursor.
#[test]
fn a_later_unported_phase_rejects_the_whole_replay_budget() {
    let mut source = config_source();
    source["items"]["tool"]["production"]["lines"][0]["runtimeMs"] = json!(100);
    let mut remote = source["items"]["tool"].clone();
    remote["uid"] = json!("remote-tool");
    remote["conditions"] = json!([{
        "uid":"spatial-work","title":"Spatial work",
        "root":{"type":"range","min":1,"query":{"selector":{"type":"any"},"distance":"any"}}
    }]);
    remote["production"]["lines"][0]["available"] = json!("spatial-work");
    source["items"]["remote-tool"] = remote;
    let config = GameConfig::from_value(source).unwrap();
    let initial = checkpoint(
        vec![
            item("home", "tool", HOME, 0),
            item("remote", "remote-tool", REMOTE, 0),
        ],
        vec![
            job("job:home", "home", "tool-idle", 100),
            job("job:remote", "remote", "tool-idle", 100),
        ],
        17,
    );
    let mut runtime = Runtime::new(initial.clone(), "tick-seed").unwrap();
    let mut identity = RuntimeIdentity::new("tick").with_ordering_locale("en-US");
    let error = runtime
        .transact_settled(|_, draft, _| {
            let result = replay(draft, 200, &config, &mut identity);
            assert!(result.is_err());
            assert_eq!(f64::from(draft.state.time), 0.0375);
            assert_eq!(draft.state.space_simulation_cursor, Some(18));
            assert_eq!(draft.state.jobs.len(), 1);
            assert_eq!(draft.state.jobs[0].id, "job:remote");
            assert_eq!(draft.state.jobs[0].remaining_ms, 100);
            assert!(draft.facts.iter().any(|fact| matches!(fact,
            EngineFact::Event(GameEvent::JobCompleted(job)) if job.job_id == "job:home")));
            result
        })
        .unwrap_err();
    assert_eq!(error.kind, ErrorKind::UnsupportedOperation);
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
}
