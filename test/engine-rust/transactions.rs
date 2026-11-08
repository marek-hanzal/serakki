use serakki_engine_experiment::engine_error::{EngineError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_random::SeededRandom;
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_worker::{Engine, Outcome};
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::json;

fn checkpoint() -> Checkpoint {
    serde_json::from_value(json!({
        "sequence": 12,
        "state": {
            "time": 720,
            "simpleMode": false,
            "entrySeen": false,
            "cheats": { "enabled": false, "everEnabled": false, "speedUpGameplay": false },
            "currentSpace": "home",
            "spaceUidByInstance": { "home": "home" },
            "items": [{
                "id": "opaque-item", "itemUid": "tool",
                "location": { "scope": "board", "space": "home", "position": { "x": 0, "y": 0 } },
                "counters": { "units": { "value": 3 } }
            }],
            "jobs": [{ "id": "opaque-job", "ownerItemId": "opaque-item", "productionUid": "line", "durationMs": 123, "remainingMs": 123 }]
        }
    }))
    .expect("Synthetic transaction checkpoint must decode")
}

#[test]
fn rejection_discards_staged_writes_sequence_and_randomness() {
    let initial = checkpoint();
    let mut runtime = Runtime::new(initial.clone(), "transaction-seed").unwrap();
    let mut expected_random = SeededRandom::new("transaction-seed");
    let failed: Result<(), _> = runtime.transact(|before, draft, random| {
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
        .transact(|before, draft, random| {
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
    runtime.transact(|_, _, _| Ok(())).unwrap();
    assert_eq!(runtime.checkpoint().sequence, initial.sequence + 1);
    let values: Vec<_> = (0..1000).map(|_| expected_random.next_f64()).collect();
    assert!(values.iter().all(|value| (0.0..1.0).contains(value)));
}

#[test]
fn unsupported_work_ends_continuous_coverage_without_a_false_later_match() {
    let mut initial = checkpoint();
    initial.state.items[0].revision = "revision:opaque".into();
    let config =
        GameConfig::from_value(json!({"items":{},"spaces":[],"start":{"currentSpaceUid":"home"}}))
            .unwrap();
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
