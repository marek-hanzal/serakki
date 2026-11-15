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

#[path = "fixture.rs"]
mod fixture;

fn config_source(conditions: Value) -> Value {
    json!({
        "groups":[{"uid":2,"title":"Tools"}],"counters":[{"uid":1,"title":"Charge"}],
        "start":{"time":720,"currentSpaceUid":3,"initialSpaceUids":[3]},
        "spaces":[{"uid":3,"width":5,"height":5,"mask":[{"x":2,"y":3}],"board":[],"atmosphereUid":5},
            {"uid":4,"width":5,"height":5,"mask":[{"x":3,"y":2}],"board":[],"atmosphereUid":5}],
        "atmospheres":[{"uid":5,"lighting":{"phases":[],"shadowCapacity":1}}],
        "items":{
            "6":{"uid":6,"counters":[{"uid":1,"initial":2.31,"min":0,"max":10}],"conditions":conditions},
            "7":{"uid":7,"groups":[2],"production":{"lines":[{"uid":8,"runtimeMs":1000,"input":[],"outcome":{"type":"sequence","outcome":[]}}]},
                "conditions":[{"uid":9,"root":{"type":"time","min":0,"max":0}}]}
        }
    })
}
fn config(conditions: Value) -> GameConfig {
    GameConfig::from_value(fixture::core(config_source(conditions)))
        .expect("Synthetic Condition Config admits its definitions")
}
fn state() -> CheckpointState {
    serde_json::from_value(json!({"time":1320.2501,"entrySeen":false,"cheats":{"everEnabled":false,"speedUpGameplay":false},
        "currentSpace":9999,"spaces":[{"id":1,"ownerId":0,"creatingDef":3,"activeDef":3}],
        "items":[{"id":2,"revision":3,"itemUid":6,"location":{"space":1,"position":{"x":2,"y":2}},"counters":{"1":{"value":2.31,"min":0,"max":10}}},
            {"id":7,"revision":8,"itemUid":7,"location":{"space":1,"position":{"x":3,"y":2}}}],"jobs":[]})).expect("Pinned Condition snapshot shape decodes")
}

// TS evaluateConditionFx.test.ts proves these facts only in the TS interpreter. A separate
// Rust plan must not unlock Production through wrong local scope, NOT, units or endpoints.
#[test]
fn availability_uses_local_definitions_and_exact_counter_and_clock_facts() {
    for endpoint in ["min", "max"] {
        let mut rule = json!({"type":"counter","counterUid":1,"min":0,"max":10});
        rule[endpoint] = Value::Null;
        assert!(
            GameConfig::from_value(fixture::core(config_source(
                json!([{"uid":11,"root":rule}])
            )))
            .is_err()
        );
    }
    let config = config(json!([{
        "uid": 10, "title": "Available",
        "root": {
            "type": "group", "uid": 100, "title": "", "operator": "and",
            "children": [{
                "type": "group", "uid": 101, "title": "", "operator": "or", "not": true,
                "children": [{
                    "type": "counter", "counterUid": 1, "min": 2.31, "minInclusive": false
                }, {
                    "type": "counter", "counterUid": 1, "max": 2.30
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
    assert!(evaluate_condition(&config, &state, &state.items[0], &10).unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[1], &9).unwrap());
    assert_eq!(state, before);

    state.time = GameTime::try_from(1320.2502).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], &10).unwrap());
    state.time = before.time;
    Rc::make_mut(&mut state.items)[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut(&1)
        .unwrap()
        .value = CounterNumber::try_from(2.32).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], &10).unwrap());
    Rc::make_mut(&mut state.items)[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut(&1)
        .unwrap()
        .value = CounterNumber::try_from(2.30).unwrap();
    assert!(!evaluate_condition(&config, &state, &state.items[0], &10).unwrap());
}

// Availability of every numeric input precedes boolean short-circuiting and all NOT.
// Presence checks stay ordinary booleans, so authors can test an absent capability explicitly.
#[test]
fn numeric_counter_absence_disables_the_whole_condition_before_or_and_not() {
    let mut state = state();
    Rc::make_mut(&mut state.items)[0].counters = None;
    let before = state.clone();
    for root in [
        json!({"type":"group","uid":102,"operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"counter","counterUid":1,"min":1}
        ]}),
        json!({"type":"group","uid":103,"operator":"and","not":true,"children":[
            {"type":"counter","counterUid":1,"min":1}
        ]}),
        json!({"type":"counter","counterUid":1,"min":1,"not":true}),
    ] {
        let config = config(json!([{"uid":10,"root":root}]));
        assert!(!evaluate_condition(&config, &state, &state.items[0], &10).unwrap());
    }
    let config = config(json!([
        {"uid":12,"root":{"type":"has-counter","counterUid":1,"not":true}},
        {"uid":13,"root":{"type":"has-counter","counterUid":1}},
        {"uid":14,"root":{"type":"group","uid":104,"operator":"and","children":[
            {"type":"counter","counterUid":1,"min":1},
            {"type":"counter","counterUid":1,"min":2,"hint":"Need some charge"}
        ]}}
    ]));
    assert!(evaluate_condition(&config, &state, &state.items[0], &12).unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[0], &13).unwrap());
    assert!(!evaluate_condition(&config, &state, &state.items[0], &14).unwrap());
    let explanation = explain_condition_context(
        &config,
        &state,
        &6,
        &state.items[0],
        &14,
        &state,
        &state.items[0].location,
    )
    .unwrap();
    assert!(!explanation.active);
    assert_eq!(explanation.rule_set_uid, Some(104));
    assert_eq!(explanation.rule_index, 1);
    assert!(explanation.has_hint);
    assert_eq!(state, before);
}

#[test]
fn spatial_admission_keeps_preorder_references_and_exact_rule_context() {
    let mut config = config(json!([{
        "uid":15, "title":"Origin first",
        "root":{"type":"group","uid":105,"title":"","operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"group","uid":106,"title":"","operator":"and","children":[
                {"type":"range","min":0,"query":{"selector":{"type":"any"},"distance":"spaces"}},
                {"type":"range","min":1,"query":{"selector":{"type":"group","groupUid":12},"distance":"any"}}
            ]}
        ]}
    }, {
        "uid":16, "title":"Reference first",
        "root":{"type":"group","uid":107,"title":"","operator":"or","children":[
            {"type":"time","min":0,"max":1439},
            {"type":"range","min":1,"query":{"selector":{"type":"item","itemUid":12},"distance":"any"}}
        ]}
    }]));
    config.spaces.get_mut(&4).unwrap().geometry.mask =
        vec![serde_json::from_value(json!({"x":2,"y":2})).unwrap()];
    let facts = state();
    let mut context = facts.clone();
    Rc::make_mut(&mut context.spaces)[0].active_def = 4;
    let subject = &facts.items[0];
    let rejected = evaluate_condition_context(
        &config,
        &facts,
        &6,
        subject,
        &15,
        &context,
        &subject.location,
    )
    .unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ConditionEvaluation { rule_set_uid:Some(group), rule_index:Some(0), reason:ConditionFailure::InvalidOrigin, .. } if *group == 106
        ))
    );
    let rejected = evaluate_condition_context(
        &config,
        &facts,
        &6,
        subject,
        &16,
        &context,
        &subject.location,
    )
    .unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ItemNotFound { item_uid:Some(uid), .. } if *uid == 12
        ))
    );
    let rejected = evaluate_condition(&config, &facts, subject, &15).unwrap_err();
    assert!(
        matches!(rejected.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ConditionEvaluation { rule_set_uid:Some(group), rule_index:Some(1), reason:ConditionFailure::MissingGroup { group_uid:missing }, .. }
                if *group == 106 && *missing == 12
        ))
    );
}

// Wrong world/context ownership can silently unlock Production or pause busy tools. Rust's
// independent spatial evaluator must observe pinned occupants through an active-definition reset.
#[test]
fn spatial_observation_pins_busy_self_and_inventory_witnesses_through_context_reset() {
    let config = config(json!([{
        "uid":17, "title":"Layout",
        "root":{"type":"group","uid":108,"title":"","operator":"and","children":[
            {"type":"counter","counterUid":1,"min":7,"max":7},
            {"type":"time","min":1320,"max":1321},
            {"type":"range","min":1,"max":1,"query":{"selector":{"type":"group","groupUid":2},"distance":"close"}},
            {"type":"range","min":1,"max":1,"query":{"selector":{"type":"any"},"distance":"self"}},
            {"type":"range","min":2,"max":2,"query":{"selector":{"type":"group","groupUid":2},"distance":"spaces"}},
            {"type":"pattern","cells":[{"dx":1,"dy":0,"expect":{"type":"group","groupUid":2}},{"dx":1,"dy":1,"expect":"empty"}]},
            {"type":"pattern","not":true,"cells":[{"dx":0,"dy":1,"expect":{"type":"any"}}]},
            {"type":"in-space","spaceUid":4}
        ]}
    }, {
        "uid":18, "title":"Edge",
        "root":{"type":"pattern","cells":[{"dx":-1,"dy":0,"expect":"empty"},{"dx":1,"dy":0,"expect":{"type":"any"}}]}
    }]));
    let mut facts = state();
    let mut interior = facts.items[1].clone();
    interior.id = 10;
    interior.revision = 11;
    interior.location.space = 6;
    Rc::make_mut(&mut facts.items).push(interior);
    Rc::make_mut(&mut facts.spaces).push(
        serde_json::from_value(json!({"id":6,"ownerId":2,"creatingDef":3,"activeDef":3})).unwrap(),
    );
    Rc::make_mut(&mut facts.jobs).push(
        serde_json::from_value(json!({
            "id":9, "ownerItemId":7, "productionUid":8, "durationMs":1000, "remainingMs":500
        }))
        .unwrap(),
    );
    let mut subject_state = facts.clone();
    subject_state.time = GameTime::try_from(720.0).unwrap();
    Rc::make_mut(&mut subject_state.items)[0]
        .counters
        .as_mut()
        .unwrap()
        .get_mut(&1)
        .unwrap()
        .value = CounterNumber::try_from(7.0).unwrap();
    let mut context = facts.clone();
    context.time = GameTime::try_from(0.0).unwrap();
    Rc::make_mut(&mut context.spaces)[0].active_def = 4;
    Rc::make_mut(&mut context.items).clear();
    Rc::make_mut(&mut context.jobs).clear();
    let mut blocker = facts.items[0].clone();
    blocker.id = 12;
    blocker.revision = 13;
    blocker.location.position.x = 3;
    blocker.location.position.y = 3;
    Rc::make_mut(&mut context.items).push(blocker.clone());
    let before_facts = facts.clone();
    let before_context = context.clone();
    assert!(
        evaluate_condition_context(
            &config,
            &facts,
            &6,
            &subject_state.items[0],
            &17,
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
            &6,
            &subject_state.items[0],
            &17,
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
        evaluate_condition_context(&config, &facts, &6, &facts.items[0], &18, &context, &edge)
            .unwrap()
    );
}
