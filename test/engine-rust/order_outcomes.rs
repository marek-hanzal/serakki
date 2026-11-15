use std::rc::Rc;

use serakki_engine::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::RuntimeDraft;
use serakki_engine::game_worker::{Engine, Outcome};
use serakki_engine::order_outcome::apply as apply_order;
use serakki_engine::outcome_result::{OutcomeBlockReason, OutcomeStatus};
use serakki_engine::prepared_outcome::ResolvedOrder;
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serde_json::{Value, json};
#[path = "fixture.rs"]
mod fixture;

fn source() -> Value {
    serde_json::from_str(include_str!("order-outcomes.json"))
        .expect("Synthetic Order fixture is valid JSON")
}
fn add_line(source: &mut Value, uid: u32, outcomes: Value) {
    source["config"]["items"]["6"]["production"]["lines"]
        .as_array_mut()
        .expect("Controller owns its authored Production line array")
        .push(json!({
            "uid":uid,"title":"Test","ui":"default","runtimeMs":0,"input":[],
            "outcome":{"type":"sequence","outcome":outcomes}
        }));
}
fn engine(source: Value) -> Engine {
    Engine::new(
        serde_json::from_value(source["checkpoint"].clone())
            .expect("Order Config and numeric checkpoint open an Engine"),
        GameConfig::from_value(fixture::core(source["config"].clone()))
            .expect("Order Config and numeric checkpoint open an Engine"),
        false,
    )
    .expect("Order Config and numeric checkpoint open an Engine")
}
fn start(owner_id: u64, uid: u32) -> Vec<u8> {
    serde_json::to_vec(&json!({"op":"production.start","payload":{
        "origin":{"kind":"tool"},"ownerItemId":owner_id,"productionUid":uid
    }}))
    .expect("Numeric Production request serializes")
}
fn counter(state: &CheckpointState, item_id: u64, uid: u32) -> i64 {
    state
        .items
        .iter()
        .find(|item| item.id == item_id)
        .expect("Expected Order participant retains its Counter")
        .counters
        .as_ref()
        .expect("Expected Order participant retains its Counter")[&uid]
        .value
        .hundredths()
}

// Captured Order candidates/conditions coexist with live busy/payment admission.
// A machine spawned by this table joins only the next Tick's Job cohort.
#[test]
fn orders_keep_captured_population_conditions_and_origin_while_paying_live_inputs() {
    let mut source = source();
    source["config"]["items"]["7"]["conditions"][0]["root"]["children"][1]["max"] = json!(721);
    source["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid":100,"title":"Changed","lighting":{"shadowCapacity":1,"phases":[]}
        }));
    source["config"]["items"]["7"]["conditions"][0]["root"]["children"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":4
        }));
    for (id, y) in [(11, 1), (13, 2)] {
        source["checkpoint"]["state"]["items"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "id":id,"revision":id+1,"itemUid":12,
                "location":{"space":1,"position":{"x":4,"y":y}}
            }));
    }
    source["checkpoint"]["identityCursor"] = json!(14);
    let order = json!({"type":"order","target":{"type":"query","itemUid":7,"distance":"any"},"productionUid":10});
    add_line(
        &mut source,
        101,
        json!([
            {"type":"item","subject":"item","itemUid":7,"quantity":{"min":1,"max":1},"placement":"drop","target":{"type":"position","spaceUid":5,"x":0,"y":1}},
            {"type":"time","time":900},
            {"type":"atmosphere","atmosphereUid":100,"duration":0},order,order
        ]),
    );
    let mut engine = engine(source.clone());
    let started = engine.command(&start(8, 101)).unwrap();
    assert!(matches!(started.outcome, Outcome::Ok { .. }));
    assert!(matches!(started.events, [GameEvent::JobStarted(_)]));
    let applied = engine
        .command(br#"{"op":"simulation.advance","payload":{"steps":1}}"#)
        .unwrap();
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    let admitted: Vec<_> = applied
        .events
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobStarted(job) = event {
                Some(job.owner_item_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(
        admitted,
        [2, 4],
        "Chebyshev ranks (2,2) before (3,0); the busy nearest candidate refuses"
    );
    assert_eq!(
        applied
            .events
            .iter()
            .filter(|event| matches!(event, GameEvent::JobCompleted(_)))
            .count(),
        1
    );
    let state = &engine.checkpoint().state;
    assert_eq!(f64::from(state.time), 900.0);
    assert_eq!((counter(state, 4, 1), counter(state, 4, 2)), (200, 0));
    assert_eq!((counter(state, 2, 1), counter(state, 6, 1)), (200, 200));
    let newborn = state
        .items
        .iter()
        .find(|item| item.item_uid == 7 && ![2, 4, 6].contains(&item.id))
        .unwrap();
    assert_eq!(newborn.location.position.x, 0);
    assert_eq!(counter(state, newborn.id, 1), 200);
    assert_eq!(state.jobs.len(), 3);
    assert_eq!(
        state
            .jobs
            .iter()
            .filter(|job| job.remaining_ms == 0)
            .count(),
        2
    );
    let completed = engine
        .command(br#"{"op":"simulation.advance","payload":{"steps":1}}"#)
        .unwrap();
    assert!(matches!(completed.outcome, Outcome::Ok { .. }));
    assert_eq!(
        completed
            .events
            .iter()
            .filter(|event| matches!(event, GameEvent::JobCompleted(_)))
            .count(),
        2
    );
    let state = &engine.checkpoint().state;
    assert_eq!((counter(state, 2, 2), counter(state, 4, 2)), (100, 100));
    assert_eq!(state.jobs.len(), 1);
    assert_eq!(state.jobs[0].id, 10);

    // Direct prepared-table admission must inspect the first physical ID before UID.
    // This deliberately unpublished duplicate cannot enter a canonical checkpoint.
    let config = GameConfig::from_value(fixture::core(source["config"].clone())).unwrap();
    let checkpoint: Checkpoint = serde_json::from_value(source["checkpoint"].clone()).unwrap();
    let snapshot = checkpoint.state;
    let candidate = snapshot
        .items
        .iter()
        .find(|item| item.id == 2)
        .unwrap()
        .clone();
    let mut stale = snapshot.items[0].clone();
    stale.id = candidate.id;
    let mut draft = RuntimeDraft::new(snapshot.clone());
    Rc::make_mut(&mut draft.state.items).insert(0, stale);
    let before = draft.state.clone();
    let order = ResolvedOrder {
        self_item_id: None,
        production_uid: 10,
        candidates: vec![candidate],
        condition_context_runtime: None,
    };
    let mut cursor = 14;
    let status = apply_order(
        &mut draft,
        &order,
        &snapshot,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
    )
    .unwrap();
    let OutcomeStatus::Blocked(block) = status else {
        panic!("The captured Order must refuse")
    };
    assert!(
        matches!(&block.reason,OutcomeBlockReason::OrderUnavailable{production_uid}if *production_uid==10)
    );
    assert_eq!(
        serde_json::to_value(EngineError::from(block)).unwrap()["domainData"],
        json!({})
    );
    assert_eq!(draft.state, before);
    assert!(draft.facts.is_empty());
    assert_eq!(cursor, 14);
}

// A zero-duration self-order replaces its paid work once per frozen Tick cohort.
#[test]
fn zero_duration_order_chains_advance_one_job_per_tick_without_recursive_admission() {
    let mut source = source();
    source["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid":100,"title":"Changed","lighting":{"shadowCapacity":1,"phases":[]}
        }));
    source["config"]["items"]["6"]["conditions"] = json!([{
        "uid":101,"title":"Old environment","root":{
            "type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":4
        }
    }]);
    add_line(
        &mut source,
        102,
        json!([
            {"type":"atmosphere","atmosphereUid":100,"duration":0},
            {"type":"order","target":{"type":"self"},"productionUid":102},
            {"type":"atmosphere","atmosphereUid":4,"duration":0}
        ]),
    );
    source["config"]["items"]["6"]["production"]["lines"][0]["available"] = json!(101);
    let mut engine = engine(source);
    let applied = engine.command(&start(8, 102)).unwrap();
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    assert!(matches!(applied.events, [GameEvent::JobStarted(_)]));
    assert_eq!(
        engine
            .checkpoint()
            .state
            .jobs
            .iter()
            .find(|job| job.owner_item_id == 8)
            .unwrap()
            .id,
        11
    );
    for expected_id in 12..=13 {
        let applied = engine
            .command(br#"{"op":"simulation.advance","payload":{"steps":1}}"#)
            .unwrap();
        assert!(matches!(applied.outcome, Outcome::Ok { .. }));
        assert_eq!(
            applied
                .events
                .iter()
                .filter(|event| matches!(event, GameEvent::JobStarted(_)))
                .count(),
            1
        );
        assert_eq!(
            applied
                .events
                .iter()
                .filter(|event| matches!(event, GameEvent::JobCompleted(_)))
                .count(),
            1
        );
        let ready = engine
            .checkpoint()
            .state
            .jobs
            .iter()
            .find(|job| job.owner_item_id == 8)
            .unwrap();
        assert_eq!((ready.id, ready.remaining_ms), (expected_id, 0));
    }
}

// Wrong stock selection destroys the wrong owned Space subtree and changes save truth.
#[test]
fn material_preference_uses_chebyshev_distance_and_cleans_the_selected_inventory() {
    let source: Value = serde_json::from_str(include_str!("material-preference.json")).unwrap();
    let mut oversized = source.clone();
    oversized["config"]["items"]["5"]["production"]["lines"][0]["input"][0]["quantity"] =
        json!(4_294_967_296_u64);
    let mut oversized = engine(oversized);
    let before = oversized.checkpoint().clone();
    let refused = oversized.command(&start(9, 6)).unwrap();
    assert!(refused.events.is_empty());
    let Outcome::Error { error } = refused.outcome else {
        panic!("Oversized material demand is unavailable")
    };
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Valid demand needs a domain refusal")
    };
    assert!(matches!(
        domain.as_ref(),
        DomainError::LineRunUnavailable {
            owner_item_id: 9,
            production_uid: 6,
            ..
        }
    ));
    assert_eq!(oversized.checkpoint(), &before);
    let mut engine = engine(source);
    let applied = engine.command(&start(9, 6)).unwrap();
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    let consumed: Vec<_> = applied
        .events
        .iter()
        .filter_map(|event| {
            if let GameEvent::ItemConsumed { source_item_id, .. } = event {
                Some(*source_item_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(consumed, [3]);
    let state = &engine.checkpoint().state;
    assert_eq!(
        state.items.iter().map(|item| item.id).collect::<Vec<_>>(),
        [9, 5]
    );
    assert_eq!(state.spaces.len(), 1);
    assert_eq!(state.jobs.len(), 1);
    assert_eq!(state.jobs[0].remaining_ms, 100);
}
