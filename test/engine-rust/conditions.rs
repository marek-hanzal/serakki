use std::rc::Rc;

use serakki_engine::condition::{
    evaluate_condition, evaluate_condition_context, explain_condition_context,
};
use serakki_engine::condition_failure::ConditionFailure;
use serakki_engine::counter::CounterNumber;
use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_persistence::CheckpointState;
use serakki_engine::game_time::GameTime;
use serde_json::{Value, json};

fn config(conditions: Value) -> GameConfig {
    GameConfig::from_value(json!({
        "groups": [{"uid":"tools", "title":"Tools"}],
        "counters": [{"uid":"charge", "title":"Charge"}],
        "start": { "currentSpaceUid": "home" },
        "spaces": [{
            "uid":"home", "width":5, "height":5, "mask":[{"x":2,"y":3}], "board":[], "atmosphereUid":"ambient"
        }, {
            "uid":"reset", "width":5, "height":5, "mask":[{"x":3,"y":2}], "board":[], "atmosphereUid":"ambient"
        }],
        "atmospheres":[{"uid":"ambient","lighting":{"phases":[],"shadowCapacity":1}}],
        "items": {
            "workshop": {
                "uid": "workshop",
                "counters": [{ "uid": "charge", "initial": 2.31, "min": 0, "max": 10 }],
                "conditions": conditions
            },
            "peer": {
                "uid": "peer",
                "groups": ["tools"],
                "production":{"lines":[{"uid":"idle","runtimeMs":1000,"input":[],"outcome":{"type":"sequence","outcome":[]}}]},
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
        "entrySeen": false,
        "cheats": { "everEnabled": false, "speedUpGameplay": false },
        "currentSpace": "unrelated-view",
        "spaceUidByInstance": { "home": "home" },
        "items": [{
            "id": "owner", "itemUid": "workshop",
            "location": { "space": "home", "position": { "x": 2, "y": 2 } },
            "counters": { "charge": { "value": 2.31, "min": 0, "max": 10 } }
        }, {
            "id": "peer", "itemUid": "peer",
            "location": { "space": "home", "position": { "x": 3, "y": 2 } }
        }],
        "jobs": []
    }))
    .expect("Synthetic Condition State must decode")
}

// TS evaluateConditionFx.test.ts proves these facts only in the TS interpreter. A separate
// Rust plan must not unlock Production through wrong local scope, NOT, units or endpoints.
#[test]
fn availability_uses_local_definitions_and_exact_counter_and_clock_facts() {
    for endpoint in ["min", "max"] {
        let mut rule = json!({"type":"counter","counterUid":"charge","min":0,"max":10});
        rule[endpoint] = Value::Null;
        let config = config(json!([{"uid":"invalid","root":rule}]));
        let state = state();
        assert!(evaluate_condition(&config, &state, &state.items[0], "invalid").is_err());
    }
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
    Rc::make_mut(&mut state.items)[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::try_from(2.32).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
    Rc::make_mut(&mut state.items)[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::try_from(2.30).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
}

// Availability of every numeric input precedes boolean short-circuiting and all NOT.
// Presence checks stay ordinary booleans, so authors can test an absent capability explicitly.
#[test]
fn numeric_counter_absence_disables_the_whole_condition_before_or_and_not() {
    let mut state = state();
    Rc::make_mut(&mut state.items)[0].counters = None;
    let before = state.clone();
    for root in [
        json!({"type":"group","uid":"either","operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"counter","counterUid":"charge","min":1}
        ]}),
        json!({"type":"group","uid":"inverted","operator":"and","not":true,"children":[
            {"type":"counter","counterUid":"charge","min":1}
        ]}),
        json!({"type":"counter","counterUid":"charge","min":1,"not":true}),
    ] {
        let config = config(json!([{"uid":"available","root":root}]));
        assert!(!evaluate_condition(&config, &state, &state.items[0], "available").unwrap());
    }
    let config = config(json!([
        {"uid":"absent","root":{"type":"has-counter","counterUid":"charge","not":true}},
        {"uid":"present","root":{"type":"has-counter","counterUid":"charge"}},
        {"uid":"hinted-missing","root":{"type":"group","uid":"missing","operator":"and","children":[
            {"type":"counter","counterUid":"charge","min":1},
            {"type":"counter","counterUid":"charge","min":2,"hint":"Need some charge"}
        ]}}
    ]));
    assert!(evaluate_condition(&config, &state, &state.items[0], "absent").unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[0], "present").unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[0], "hinted-missing").unwrap());
    let explanation = explain_condition_context(
        &config,
        &state,
        "workshop",
        &state.items[0],
        "hinted-missing",
        &state,
        &state.items[0].location,
    )
    .unwrap();
    assert!(!explanation.active);
    assert_eq!(explanation.rule_set_uid.as_deref(), Some("missing"));
    assert_eq!(explanation.rule_index, 1);
    assert_eq!(explanation.hint.as_deref(), Some("Need some charge"));
    assert_eq!(state, before);
}

#[test]
fn spatial_admission_keeps_preorder_references_and_exact_rule_context() {
    let mut config = config(json!([{
        "uid":"origin-first", "title":"Origin first",
        "root":{"type":"group","uid":"outer","title":"","operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"group","uid":"inner","title":"","operator":"and","children":[
                {"type":"range","min":0,"query":{"selector":{"type":"any"},"distance":"spaces"}},
                {"type":"range","min":1,"query":{"selector":{"type":"group","groupUid":"absent"},"distance":"any"}}
            ]}
        ]}
    }, {
        "uid":"reference-first", "title":"Reference first",
        "root":{"type":"group","uid":"references","title":"","operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"range","min":1,"query":{"selector":{"type":"item","itemUid":"absent"},"distance":"any"}}
        ]}
    }]));
    config.spaces.get_mut("reset").unwrap()["mask"] = json!([{"x":2,"y":2}]);
    let facts = state();
    let mut context = facts.clone();
    Rc::make_mut(&mut context.space_uid_by_instance).insert("home".into(), "reset".into());
    let subject = &facts.items[0];
    let rejected = evaluate_condition_context(
        &config,
        &facts,
        "workshop",
        subject,
        "origin-first",
        &context,
        &subject.location,
    )
    .unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ConditionEvaluation { rule_set_uid:Some(group), rule_index:Some(0), reason:ConditionFailure::InvalidOrigin, .. } if group == "inner"
        ))
    );
    let rejected = evaluate_condition_context(
        &config,
        &facts,
        "workshop",
        subject,
        "reference-first",
        &context,
        &subject.location,
    )
    .unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ItemNotFound { item_uid:Some(uid), .. } if uid == "absent"
        ))
    );
    let rejected = evaluate_condition(&config, &facts, subject, "origin-first").unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ConditionEvaluation { rule_set_uid:Some(group), rule_index:Some(1), reason:ConditionFailure::MissingGroup { group_uid:missing }, .. }
                if group == "inner" && missing == "absent"
        ))
    );
}

// Wrong world/context ownership can silently unlock Production or pause busy tools. Rust's
// independent spatial evaluator must observe pinned occupants through an active-definition reset.
#[test]
fn spatial_observation_pins_busy_self_and_inventory_witnesses_through_context_reset() {
    let config = config(json!([{
        "uid":"layout", "title":"Layout",
        "root":{"type":"group","uid":"physical","title":"","operator":"and","children":[
            {"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":"tools"},"distance":"close"}},
            {"type":"range","min":1,"max":1,"query":{"selector":{"type":"any"},"distance":"self"}},
            {"type":"range","min":2,"max":2,"query":{"selector":{"type":"group","groupUid":"tools"},"distance":"spaces"}},
            {"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"group","groupUid":"tools"}},{"dx":1,"dy":1,"expect":"empty"}]},
            {"type":"pattern","not":true,"cells":[{"dx":0,"dy":1,"expect":{"type":"any"}}]},
            {"type":"in-space","spaceUid":"reset"}
        ]}
    }, {
        "uid":"edge", "title":"Edge",
        "root":{"type":"pattern","cells":[{"dx":-1,"dy":0,"expect":"empty"},{"dx":1,"dy":0,"expect":{"type":"any"}}]}
    }]));
    let mut facts = state();
    let mut interior = facts.items[1].clone();
    interior.id = "interior".into();
    interior.location.space = "inventory".into();
    Rc::make_mut(&mut facts.items).push(interior);
    Rc::make_mut(&mut facts.space_uid_by_instance).insert("inventory".into(), "home".into());
    Rc::make_mut(&mut facts.jobs).push(serde_json::from_value(json!({
        "id":"busy-peer", "ownerItemId":"peer", "productionUid":"idle", "durationMs":1000, "remainingMs":500
    })).unwrap());
    let mut context = facts.clone();
    Rc::make_mut(&mut context.space_uid_by_instance).insert("home".into(), "reset".into());
    Rc::make_mut(&mut context.items).clear();
    Rc::make_mut(&mut context.jobs).clear();
    let mut blocker = facts.items[0].clone();
    blocker.id = "late-blocker".into();
    blocker.location.position.x = 3;
    blocker.location.position.y = 3;
    Rc::make_mut(&mut context.items).push(blocker.clone());
    let before_facts = facts.clone();
    let before_context = context.clone();
    assert!(
        evaluate_condition_context(
            &config,
            &facts,
            "workshop",
            &facts.items[0],
            "layout",
            &context,
            &facts.items[0].location
        )
        .unwrap()
    );
    assert_eq!(facts, before_facts);
    assert_eq!(context, before_context);

    // This late pinned occupant must still invalidate Empty after the positive cell matched.
    Rc::make_mut(&mut facts.items).push(blocker);
    assert!(
        !evaluate_condition_context(
            &config,
            &facts,
            "workshop",
            &facts.items[0],
            "layout",
            &context,
            &facts.items[0].location
        )
        .unwrap()
    );
    Rc::make_mut(&mut facts.items)[1].location.position.x = 1;
    Rc::make_mut(&mut facts.items)[1].location.position.y = 0;
    let mut edge = facts.items[0].location.clone();
    edge.position.x = 0;
    edge.position.y = 0;
    assert!(
        evaluate_condition_context(
            &config,
            &facts,
            "workshop",
            &facts.items[0],
            "edge",
            &context,
            &edge
        )
        .unwrap()
    );
}
