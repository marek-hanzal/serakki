use std::rc::Rc;

use serakki_engine_experiment::counter_state_issue::CounterStateIssueReason;
use serakki_engine_experiment::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_random::{SeededRandom, seed_ticket};
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_tick::replay;
use serakki_engine_experiment::game_worker::{Engine, Outcome};
use serakki_engine_experiment::job_time_issue::JobTimeIssueReason;
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_admission::assert_valid;
use serakki_engine_experiment::runtime_check_result::RuntimeCheckIssue;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;

fn config() -> GameConfig {
    GameConfig::from_value(json!({
        "counters": [{"uid":"units", "title":"Units"}],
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
            "entrySeen": false,
            "cheats": { "everEnabled": false, "speedUpGameplay": false },
            "currentSpace": HOME,
            "spaceUidByInstance": { HOME: "home" },
            "items": [{
                "id": "opaque-item", "itemUid": "tool",
                "location": { "space": HOME, "position": { "x": 0, "y": 0 } },
                "counters": { "units": { "value": 3, "min": 0, "max": 10 } }
            }],
            "jobs": [{ "id": "opaque-job", "ownerItemId": "opaque-item", "productionUid": "line", "durationMs": 123, "remainingMs": 123 }]
        }
    }))
    .expect("Synthetic transaction checkpoint must decode")
}

#[test]
fn rejection_discards_staged_writes_sequence_and_randomness() {
    let mut config = config();
    config.atmospheres.insert(
        "clear".into(),
        json!({ "uid": "clear", "title": "Clear", "lighting": { "shadowCapacity": 1, "phases": [] } }),
    );
    let mut initial = checkpoint();
    initial.state.atmosphere_by_space = Some(
        serde_json::from_value(json!({ HOME: { "atmosphereUid": "clear" } }))
            .expect("Synthetic transaction Atmosphere override must decode"),
    );
    let mut runtime = Runtime::new(initial.clone(), "transaction-seed").unwrap();
    let mut expected_random = SeededRandom::new("transaction-seed");
    let failed: Result<(), _> = runtime.transact(&config, |before, draft, random| {
        draft.state.entry_seen = true;
        draft.state.cheats.ever_enabled = true;
        assert!(!before.entry_seen);
        assert!(!before.cheats.ever_enabled);
        let _ = random.next_u64();
        Err(EngineError::new(ErrorKind::InvalidRuntime, "Rejected tail"))
    });
    assert!(failed.is_err());
    assert_eq!(runtime.checkpoint(), &initial);
    let draw = runtime
        .transact(&config, |before, draft, random| {
            draft.state.entry_seen = true;
            assert!(!before.entry_seen);
            Ok(random.next_u64())
        })
        .unwrap();
    assert_eq!(draw, expected_random.next_u64());
    assert_eq!(runtime.checkpoint().sequence, initial.sequence + 1);
    assert!(runtime.checkpoint().state.entry_seen);
    let mut expected = initial.clone();
    expected.sequence += 1;
    expected.state.entry_seen = true;
    assert_eq!(runtime.checkpoint(), &expected);
    runtime.transact(&config, |_, _, _| Ok(())).unwrap();
    assert_eq!(runtime.checkpoint().sequence, initial.sequence + 1);
    let values: Vec<_> = (0..1000).map(|_| expected_random.next_f64()).collect();
    assert!(values.iter().all(|value| (0.0..1.0).contains(value)));

    // Public callers may mutate the same Config; prior admission must not become a receipt.
    let admitted = runtime.checkpoint().clone();
    let events = runtime.events().to_vec();
    config.counter_uids.clear();
    config.atmospheres.clear();
    config
        .items
        .get_mut("tool")
        .expect("Synthetic owner definition must exist")
        .production = None;
    let expected_issues = vec![
        RuntimeCheckIssue::CounterState {
            item_id: "opaque-item".into(),
            counter_uid: "units".into(),
            reason: CounterStateIssueReason::Unexpected,
        },
        RuntimeCheckIssue::AtmosphereState { space: HOME.into() },
        RuntimeCheckIssue::JobLineMissing {
            job_id: "opaque-job".into(),
            owner_item_id: "opaque-item".into(),
            production_uid: "line".into(),
        },
    ];
    let error = runtime
        .transact(&config, |_, _, _| Ok(()))
        .expect_err("Public Runtime must recheck even an unchanged candidate under mutated Config");
    assert!(matches!(&error.kind, ErrorKind::Domain(domain)
        if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
            if result.issues == expected_issues)));
    assert_eq!(runtime.checkpoint(), &admitted);
    assert_eq!(runtime.events(), events);

    let mut cold = admitted;
    for item in Rc::make_mut(&mut cold.state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    let before = cold.clone();
    let mut engine = Engine::new(
        cold,
        config,
        "cold-admission",
        RuntimeIdentity::new("cold-admission"),
        false,
    )
    .unwrap();
    let first = engine.apply(r#"{"op":"game.acknowledgeEntry","payload":{}}"#);
    assert!(matches!(&first.outcome, Outcome::Error { error }
        if matches!(&error.kind, ErrorKind::Domain(domain)
            if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
                if result.issues == expected_issues))));
    assert_eq!(first.checkpoint, &before);
    assert!(first.events.is_empty());
    assert_eq!(engine.checkpoint(), &before);
}

#[test]
fn unsupported_work_ends_continuous_coverage_without_a_false_later_match() {
    let mut initial = checkpoint();
    Rc::make_mut(&mut initial.state.items)[0].revision = "revision:opaque".into();
    let config = config();
    let mut engine = Engine::new(
        initial.clone(),
        config,
        "coverage-seed",
        RuntimeIdentity::new("coverage"),
        false,
    )
    .unwrap();
    let unsupported = engine.apply(r#"{"op":"interaction.cancel","payload":{"interactionId":1}}"#);
    assert!(matches!(
        unsupported.outcome,
        Outcome::Error { error } if error.kind == ErrorKind::UnsupportedOperation
    ));
    let later = engine.apply(r#"{"op":"game.acknowledgeEntry","payload":{}}"#);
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
    for item in Rc::make_mut(&mut initial.state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    assert_valid(&initial.state, &config).expect("The initial paid world must be valid");
    let mut runtime = Runtime::new(initial.clone(), "late-admission-seed")
        .expect("Synthetic paid Runtime must initialize");
    let mut identity = RuntimeIdentity::new("late-admission");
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
            draft.state.entry_seen = true;
            Ok(random.next_u64())
        })
        .expect("A valid scalar mutation must continue after an admission failure");
    assert_eq!(draw, SeededRandom::new("late-admission-seed").next_u64());
    let mut expected = paid;
    expected.sequence += 1;
    expected.state.entry_seen = true;
    assert_eq!(runtime.checkpoint(), &expected);
    assert!(runtime.events().is_empty());

    // Engine reuse must retain the paid predecessor after a late invalid Tick, too.
    let mut engine = Engine::new(
        initial,
        config,
        "engine-late-admission",
        RuntimeIdentity::new("engine-late-admission"),
        false,
    )
    .unwrap();
    let acknowledge = r#"{"op":"game.acknowledgeEntry","payload":{}}"#;
    assert!(matches!(
        engine.apply(acknowledge).outcome,
        Outcome::Ok { .. }
    ));
    let warm = engine.checkpoint().clone();
    let noop = engine.apply(acknowledge);
    assert!(matches!(noop.outcome, Outcome::Ok { .. }));
    assert_eq!(noop.checkpoint, &warm);
    let started = engine.apply(r#"{"op":"production.start","payload":{"origin":{"kind":"tool"},"ownerItemId":"producer","productionUid":"paid"}}"#);
    assert!(matches!(started.outcome, Outcome::Ok { .. }));
    let engine_paid = started.checkpoint.clone();
    assert!(!started.events.is_empty());
    let ready = engine_paid
        .state
        .jobs
        .iter()
        .find(|job| job.owner_item_id == "producer" && job.production_uid == "paid")
        .expect("Engine start must retain paid ready work");
    assert_eq!((ready.duration_ms, ready.remaining_ms), (0, 0));
    let failed = engine.apply(r#"{"op":"simulation.advance","payload":{"steps":1}}"#);
    assert!(matches!(&failed.outcome, Outcome::Error { error }
        if matches!(&error.kind, ErrorKind::Domain(domain)
            if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
                if result.issues == [RuntimeCheckIssue::CurrentPlaylistMissing { playlist_uid: "missing".into() }]))));
    assert_eq!(failed.checkpoint, &engine_paid);
    assert!(failed.events.is_empty());
    let followup = engine.apply(acknowledge);
    assert!(matches!(followup.outcome, Outcome::Ok { .. }));
    assert_eq!(followup.checkpoint, &engine_paid);
    assert!(followup.events.is_empty());
}

// Prepared owner slots must preserve the standalone diagnostic receipt, including malformed
// duplicates. A false continuation gate keeps this proof at admission rather than completion.
#[test]
fn job_admission_keeps_first_occurrences_and_order_with_or_without_prepared_population() {
    const UNSAFE_DURATION: u64 = 9_007_199_254_740_992;
    let source = json!({
        "counters": [{ "uid": "units", "title": "Units" }],
        "start": { "currentSpaceUid": "home" },
        "spaces": [{ "uid": "home", "width": 2, "height": 1, "board": [] }],
        "items": {
            "tool": {
                "uid": "tool",
                "counters": [{ "uid": "units", "initial": 3, "min": 0, "max": 10 }],
                "conditions": [{ "uid": "paused", "title": "Paused", "root": { "type": "time", "min": 0, "max": 0 } }],
                "production": { "lines": [{ "uid": "line", "input": [], "runtimeMs": 123,
                    "runWhile": "paused", "outcome": { "type": "sequence", "outcome": [] }
                }] }
            },
            "plain": { "uid": "plain" }
        }
    });
    let config = GameConfig::from_value(source.clone()).unwrap();
    let mut initial = checkpoint();
    Rc::make_mut(&mut initial.state.items)[0].revision = "revision:first".into();
    let mut second = initial.state.items[0].clone();
    second.item_uid = "plain".into();
    second.counters = None;
    second.location.position.x = 1;
    second.revision = "revision:second".into();
    Rc::make_mut(&mut initial.state.items).push(second);
    initial.state.jobs = serde_json::from_value(json!([
        { "id": "duplicate-job", "ownerItemId": "opaque-item", "productionUid": "line",
            "durationMs": UNSAFE_DURATION, "remainingMs": 123 },
        { "id": "duplicate-job", "ownerItemId": "opaque-item", "productionUid": "line",
            "durationMs": 1, "remainingMs": 1 }
    ]))
    .unwrap();
    let expected_issues = vec![
        RuntimeCheckIssue::DuplicateItemId {
            item_id: "opaque-item".into(),
        },
        RuntimeCheckIssue::DuplicateJobId {
            job_id: "duplicate-job".into(),
        },
        RuntimeCheckIssue::JobOwnerMultipleActive {
            owner_item_id: "opaque-item".into(),
            job_ids: vec!["duplicate-job".into(), "duplicate-job".into()],
        },
        RuntimeCheckIssue::JobTimeInvalid {
            job_id: "duplicate-job".into(),
            duration_ms: UNSAFE_DURATION,
            remaining_ms: 123,
            reason: JobTimeIssueReason::InvalidDuration,
        },
        RuntimeCheckIssue::JobTimeInvalid {
            job_id: "duplicate-job".into(),
            duration_ms: UNSAFE_DURATION,
            remaining_ms: 123,
            reason: JobTimeIssueReason::InvalidDuration,
        },
    ];
    let error = assert_valid(&initial.state, &config).expect_err("Malformed Jobs must reject");
    assert!(matches!(&error.kind, ErrorKind::Domain(domain)
        if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
            if result.issues == expected_issues)));
    for (label, operation) in [
        ("cold", r#"{"op":"game.acknowledgeEntry","payload":{}}"#),
        (
            "prepared",
            r#"{"op":"simulation.advance","payload":{"steps":1}}"#,
        ),
    ] {
        let mut engine = Engine::new(
            initial.clone(),
            GameConfig::from_value(source.clone()).unwrap(),
            "job-admission",
            RuntimeIdentity::new("job-admission"),
            false,
        )
        .unwrap();
        let failed = engine.apply(operation);
        assert!(
            matches!(&failed.outcome, Outcome::Error { error }
            if matches!(&error.kind, ErrorKind::Domain(domain)
                if matches!(domain.as_ref(), DomainError::RuntimeInvalid { result }
                    if result.issues == expected_issues))),
            "{label}: {:?}",
            failed.outcome
        );
        assert_eq!(failed.checkpoint, &initial, "{label}");
        assert!(failed.events.is_empty(), "{label}");
        assert_eq!(engine.checkpoint(), &initial, "{label}");
    }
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

#[test]
fn nested_move_seed_uses_ecmascript_rounding_on_a_decimal_tie() {
    let ticket = 65_537.0 / 131_072.0;
    let label = seed_ticket(ticket);
    assert_eq!(label, "0.5000076293945312");
    let mut step_random = SeededRandom::new(&format!("serakki:move-step:v1:{label}"));
    assert_eq!((step_random.next_f64() * 8.0).floor(), 1.0);
}
