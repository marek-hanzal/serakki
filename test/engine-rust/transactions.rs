use serakki_engine_experiment::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_random::SeededRandom;
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_tick::replay;
use serakki_engine_experiment::game_worker::{Engine, Outcome};
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_admission::assert_valid;
use serakki_engine_experiment::runtime_check_result::RuntimeCheckIssue;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;

fn config() -> GameConfig {
    GameConfig::from_value(json!({
        "start": { "currentSpaceUid": "home" },
        "spaces": [{ "uid": "home", "width": 1, "height": 1, "board": [] }],
        "items": { "tool": {
            "uid": "tool", "counters": [{ "uid": "units", "initial": 3, "min": 0, "max": 10 }],
            "production": { "lines": [{ "uid": "line", "input": [], "runtimeMs": 123, "outcome": { "type": "sequence", "outcome": [] } }] }
        }}
    }))
    .expect("Synthetic transaction Config must decode")
}

fn checkpoint() -> Checkpoint {
    serde_json::from_value(json!({
        "sequence": 12,
        "state": {
            "time": 720,
            "simpleMode": false,
            "entrySeen": false,
            "cheats": { "enabled": false, "everEnabled": false, "speedUpGameplay": false },
            "currentSpace": HOME,
            "spaceUidByInstance": { HOME: "home" },
            "items": [{
                "id": "opaque-item", "itemUid": "tool",
                "location": { "scope": "board", "space": HOME, "position": { "x": 0, "y": 0 } },
                "counters": { "units": { "value": 3 } }
            }],
            "jobs": [{ "id": "opaque-job", "ownerItemId": "opaque-item", "productionUid": "line", "durationMs": 123, "remainingMs": 123 }]
        }
    }))
    .expect("Synthetic transaction checkpoint must decode")
}

#[test]
fn rejection_discards_staged_writes_sequence_and_randomness() {
    let config = config();
    let initial = checkpoint();
    let mut runtime = Runtime::new(initial.clone(), "transaction-seed").unwrap();
    let mut expected_random = SeededRandom::new("transaction-seed");
    let failed: Result<(), _> = runtime.transact(&config, |before, draft, random| {
        draft.state.simple_mode = true;
        draft.state.cheats.ever_enabled = true;
        assert!(!before.simple_mode);
        assert!(!before.cheats.ever_enabled);
        let _ = random.next_u64();
        Err(EngineError::new(ErrorKind::InvalidRuntime, "Rejected tail"))
    });
    assert!(failed.is_err());
    assert_eq!(runtime.checkpoint(), &initial);
    let draw = runtime
        .transact(&config, |before, draft, random| {
            draft.state.simple_mode = true;
            assert!(!before.simple_mode);
            Ok(random.next_u64())
        })
        .unwrap();
    assert_eq!(draw, expected_random.next_u64());
    assert_eq!(runtime.checkpoint().sequence, initial.sequence + 1);
    assert!(runtime.checkpoint().state.simple_mode);
    let mut expected = initial.clone();
    expected.sequence += 1;
    expected.state.simple_mode = true;
    assert_eq!(runtime.checkpoint(), &expected);
    runtime.transact(&config, |_, _, _| Ok(())).unwrap();
    assert_eq!(runtime.checkpoint().sequence, initial.sequence + 1);
    let values: Vec<_> = (0..1000).map(|_| expected_random.next_f64()).collect();
    assert!(values.iter().all(|value| (0.0..1.0).contains(value)));
}

#[test]
fn unsupported_work_ends_continuous_coverage_without_a_false_later_match() {
    let mut initial = checkpoint();
    initial.state.items[0].revision = "revision:opaque".into();
    let config = config();
    let mut engine = Engine::new(
        initial.clone(),
        config,
        "coverage-seed",
        RuntimeIdentity::new("coverage"),
    )
    .unwrap();
    let unsupported = engine.apply(r#"{"op":"interaction.cancel","payload":{"interactionId":1}}"#);
    assert!(matches!(
        unsupported.outcome,
        Outcome::Error { error } if error.kind == ErrorKind::UnsupportedOperation
    ));
    let later = engine.apply(r#"{"op":"game.setSimpleMode","payload":{"enabled":true}}"#);
    assert!(matches!(
        later.outcome,
        Outcome::Error { error } if error.kind == ErrorKind::UnsupportedOperation
    ));
    assert_eq!(engine.checkpoint(), &initial);
}

// A zero-duration start commits paid ready work. A missing Playlist in its next Tick must
// reject the whole completion candidate, preserving that already-paid predecessor rather
// than refunding start, while rolling back clock, work, receipts and gameplay entropy.
#[test]
fn late_tick_admission_preserves_paid_predecessor_and_entropy_before_valid_followup() {
    let mut source: Value = serde_json::from_str(include_str!("production-start.json"))
        .expect("Synthetic paid-start fixture must be valid JSON");
    let line = &mut source["config"]["items"]["forge"]["production"]["lines"][0];
    line["runtimeMs"] = json!(0);
    line["outcome"] = json!({ "type": "sequence", "outcome": [
        { "type": "counter", "counterUid": "charge", "delta": 0.1 },
        { "type": "playlist", "playlistUid": "missing" }
    ] });
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Missing Playlist references remain schema-admitted authored input");
    let mut initial: Checkpoint =
        serde_json::from_value(json!({ "sequence": 12, "state": source["state"] }))
            .expect("Synthetic paid-start checkpoint must decode");
    for item in &mut initial.state.items {
        item.revision = format!("revision:{}", item.id);
    }
    assert_valid(&initial.state, &config).expect("The initial paid world must be valid");
    let mut runtime = Runtime::new(initial.clone(), "late-admission-seed")
        .expect("Synthetic paid Runtime must initialize");
    let mut identity = RuntimeIdentity::new("late-admission").with_ordering_locale("en-US");
    let job = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "producer", "paid", &config, &mut identity)
        })
        .expect("Starting paid ready work must commit before its first Tick");
    assert_eq!((job.duration_ms, job.remaining_ms), (0, 0));
    let paid = runtime.checkpoint().clone();
    let paid_json =
        serde_json::to_value(&paid).expect("Paid predecessor must serialize before Tick");
    assert_eq!(paid.sequence, initial.sequence + 1);
    assert!(
        paid.state
            .jobs
            .iter()
            .any(|candidate| candidate.id == job.id)
    );
    assert!(!paid.state.items.iter().any(|item| item.id == "material:a"));
    assert_eq!(
        paid.state
            .items
            .iter()
            .find(|item| item.id == "producer")
            .expect("Paid owner must survive")
            .counters
            .as_ref()
            .expect("Paid owner retains its Counter")["charge"]
            .value
            .hundredths(),
        540
    );
    let paid_events = runtime.events().to_vec();
    assert!(!paid_events.is_empty());
    let error = runtime
        .transact_settled(&config, |_, draft, random| {
            let _ = random.next_u64();
            replay(draft, 100, &config, &mut identity)?;
            assert_eq!(draft.state.current_playlist_uid.as_deref(), Some("missing"));
            assert!(
                !draft
                    .state
                    .jobs
                    .iter()
                    .any(|candidate| candidate.id == job.id)
            );
            Ok(())
        })
        .expect_err("An invalid completed candidate must be rejected before publication");
    assert!(matches!(&error.kind, ErrorKind::Domain(domain)
        if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
            if result.issues == [RuntimeCheckIssue::CurrentPlaylistMissing { playlist_uid: "missing".into() }])));
    assert_eq!(runtime.checkpoint(), &paid);
    assert_eq!(
        serde_json::to_value(runtime.checkpoint()).unwrap(),
        paid_json
    );
    assert_eq!(runtime.events(), paid_events);
    assert_eq!(
        identity.issue().expect("Issued identities stay consumed"),
        "late-admission:3"
    );
    let draw = runtime
        .transact(&config, |_, draft, random| {
            draft.state.simple_mode = true;
            Ok(random.next_u64())
        })
        .expect("A valid scalar mutation must continue after an admission failure");
    assert_eq!(draw, SeededRandom::new("late-admission-seed").next_u64());
    let mut expected = paid;
    expected.sequence += 1;
    expected.state.simple_mode = true;
    assert_eq!(runtime.checkpoint(), &expected);
    assert!(runtime.events().is_empty());
}

// Live replay compares randomized world truth, so a different seeded stream would end valid
// shadow coverage. These bits come from the installed Effect Random, including its cache refill.
#[test]
fn seeded_gameplay_matches_effect_utf8_and_refill_vectors() {
    for (seed, expected) in [
        (
            "example",
            [
                0x3fc4e9a4f2e28868_u64,
                0x3fe619cff67068a3,
                0x3feafa1125811102,
                0x3fef7e1052f7322e,
                0x3fe73a1b961b268a,
            ],
        ),
        (
            "Žluťoučký🌕",
            [
                0x3fdfc31596ea0cee,
                0x3fd0cdb7a2b05260,
                0x3fc47e75bce17880,
                0x3fad1baee8ece8e0,
                0x3fecb4ae1e826d61,
            ],
        ),
    ] {
        let mut random = SeededRandom::new(seed);
        let mut observed = Vec::new();
        for ordinal in 0..130 {
            let draw = random.next_f64();
            if [0, 1, 127, 128, 129].contains(&ordinal) {
                observed.push(draw.to_bits());
            }
        }
        assert_eq!(observed, expected, "Effect seed {seed}");
    }
}
