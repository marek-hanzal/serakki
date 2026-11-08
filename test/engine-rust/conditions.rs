use serakki_engine_experiment::condition::evaluate_condition;
use serakki_engine_experiment::condition_failure::ConditionFailure;
use serakki_engine_experiment::counter::CounterNumber;
use serakki_engine_experiment::engine_error::{DomainError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::CheckpointState;
use serakki_engine_experiment::game_time::GameTime;
use serde_json::{Value, json};

fn config(conditions: Value) -> GameConfig {
    GameConfig::from_value(json!({
        "start": { "currentSpaceUid": "home" },
        "spaces": [],
        "items": {
            "workshop": {
                "uid": "workshop",
                "counters": [{ "uid": "charge", "min": 0, "max": 10 }],
                "conditions": conditions
            },
            "peer": {
                "uid": "peer",
                "conditions": [{
                    "uid": "available", "title": "Peer-local Condition",
                    "root": { "type": "time", "min": 0, "max": 0 }
                }]
            }
        }
    }))
    .expect("Synthetic Condition Config must decode")
}

fn state() -> CheckpointState {
    serde_json::from_value(json!({
        "time": 1320.2501,
        "simpleMode": false,
        "entrySeen": false,
        "cheats": { "enabled": false, "everEnabled": false, "speedUpGameplay": false },
        "currentSpace": "unrelated-view",
        "spaceUidByInstance": { "home": "home" },
        "items": [{
            "id": "owner", "itemUid": "workshop",
            "location": { "scope": "board", "space": "home", "position": { "x": 2, "y": 2 } },
            "counters": { "charge": { "value": 2.31 } }
        }, {
            "id": "peer", "itemUid": "peer",
            "location": { "scope": "board", "space": "home", "position": { "x": 3, "y": 2 } }
        }],
        "jobs": []
    }))
    .expect("Synthetic Condition State must decode")
}

// TS evaluateConditionFx.test.ts proves these facts only in the TS interpreter. A separate
// Rust plan must not unlock Production through wrong local scope, NOT, units or endpoints.
#[test]
fn availability_uses_local_definitions_and_exact_counter_and_clock_facts() {
    let config = config(json!([{
        "uid": "available", "title": "Available",
        "root": {
            "type": "group", "uid": "all", "title": "", "operator": "and",
            "children": [{
                "type": "group", "uid": "neither", "title": "", "operator": "or", "not": true,
                "children": [{
                    "type": "counter", "counterUid": "charge", "min": 2.31, "minInclusive": false
                }, {
                    "type": "counter", "counterUid": "charge", "max": 2.30
                }]
            }, {
                "type": "time", "min": 1320, "max": 360
            }, {
                "type": "time", "min": 1320.2501, "max": 1320.2501
            }, {
                "type": "time", "min": 0, "max": 0, "not": true
            }]
        }
    }]));
    let mut state = state();
    let before = state.clone();
    assert!(evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[1], "available").unwrap());
    assert_eq!(state, before);

    state.time = GameTime::try_from(1320.2502).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
    state.time = before.time;
    state.items[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::try_from(2.32).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
    state.items[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::try_from(2.30).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
}

// A passing first alternative must not hide broken Self admission in this new backend.
// TS evaluateConditionFx.test.ts already protects the analogous ordered preflight contract.
#[test]
fn later_counter_admission_rejects_before_boolean_short_circuiting() {
    let config = config(json!([{
        "uid": "available", "title": "Available",
        "root": {
            "type": "group", "uid": "either", "title": "", "operator": "or",
            "children": [{
                "type": "time", "min": 0, "max": 1439
            }, {
                "type": "counter", "counterUid": "charge", "min": 1
            }]
        }
    }]));
    let mut state = state();
    state.items[0].counters = None;
    let before = state.clone();
    let error = evaluate_condition(&config, &state, &state.items[0], "available").unwrap_err();
    let ErrorKind::Domain(domain) = &error.kind else {
        panic!("Expected a typed Condition error");
    };
    assert!(matches!(domain.as_ref(), DomainError::ConditionEvaluation {
        reason: ConditionFailure::MissingCounter { counter_uid }, ..
    } if counter_uid == "charge"));
    assert!(error.message.contains("missing-counter charge"));
    assert_eq!(state, before);
}

// TS tests exercise working spatial Rules; they cannot catch a partial Rust backend
// inventing a boolean instead of ending parity when required geometry is unavailable.
#[test]
fn unported_spatial_admission_cannot_hide_in_a_passing_alternative() {
    let config = config(json!([{
        "uid": "presence", "title": "Presence",
        "root": {
            "type": "group", "uid": "either", "title": "", "operator": "or",
            "children": [{
                "type": "time", "min": 0, "max": 1439
            }, {
                "type": "range", "min": 1,
                "query": { "selector": { "type": "any" }, "distance": "any" }
            }]
        }
    }, {
        "uid": "light", "title": "Light",
        "root": { "type": "illumination", "min": 0 }
    }]));
    let state = state();
    for condition_uid in ["presence", "light"] {
        let error =
            evaluate_condition(&config, &state, &state.items[0], condition_uid).unwrap_err();
        assert_eq!(error.kind, ErrorKind::UnsupportedOperation);
        assert!(error.message.contains("Board geometry admission"));
    }
}
