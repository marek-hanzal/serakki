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
use serakki_engine::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

fn source() -> Value {
    serde_json::from_str(include_str!("order-outcomes.json"))
        .expect("Synthetic Order fixture is JSON")
}

fn add_line(source: &mut Value, uid: &str, outcomes: Value) {
    source["config"]["items"]["controller"]["production"]["lines"]
        .as_array_mut()
        .expect("Synthetic controller owns Production lines")
        .push(json!({
            "uid":uid,"title":uid,"ui":"default","runtimeMs":0,"input":[],
            "outcome":{"type":"sequence","outcome":outcomes}
        }));
}

fn engine(source: Value) -> Engine {
    let config =
        GameConfig::from_value(source["config"].clone()).expect("Synthetic Config is admitted");
    let mut state: CheckpointState =
        serde_json::from_value(source["state"].clone()).expect("Synthetic State is admitted");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    Engine::new(
        Checkpoint { sequence: 0, state },
        config,
        "order-gameplay",
        RuntimeIdentity::new("orders"),
        false,
    )
    .expect("Synthetic checkpoint opens the native engine")
}

fn start(owner_id: &str, uid: &str) -> String {
    json!({"op":"production.start","payload":{
        "origin":{"kind":"tool"},"ownerItemId":owner_id,
        "productionUid":uid
    }})
    .to_string()
}

fn counter(state: &CheckpointState, item_id: &str, uid: &str) -> i64 {
    state
        .items
        .iter()
        .find(|item| item.id == item_id)
        .expect("Synthetic Item is live")
        .counters
        .as_ref()
        .expect("Synthetic Item owns its Counters")[uid]
        .value
        .hundredths()
}

// Rust must preserve pinned Order gates/populations while live busy admission selects
// distinct machines; newly admitted zero-duration Jobs cannot finish in the same Tick cohort.
#[test]
fn orders_keep_captured_population_conditions_and_origin_while_paying_live_inputs() {
    let mut source = source();
    source["config"]["items"]["machine"]["conditions"][0]["root"]["children"][1]["max"] =
        json!(721);
    source["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid":"atmosphere:changed","title":"Changed","lighting":{"shadowCapacity":1,"phases":[]}
        }));
    source["config"]["items"]["machine"]["conditions"][0]["root"]["children"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":"atmosphere:fixture"
        }));
    for y in 1..=2 {
        source["state"]["items"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "id":format!("stock:{y}"), "itemUid":"stock",
                "location":{"space":"[\"global\",\"home\"]","position":{"x":4,"y":y}}
            }));
    }
    let order = json!({"type":"order","target":{"type":"query","itemUid":"machine","distance":"any"},"productionUid":"spend"});
    add_line(
        &mut source,
        "twice",
        json!([
            {"type":"item","subject":"item","itemUid":"machine","quantity":{"min":1,"max":1},"placement":"drop","target":{"type":"position","spaceUid":"home","x":0,"y":1}},
            {"type":"time","time":900},
            {"type":"atmosphere","atmosphereUid":"atmosphere:changed","duration":0},order,order
        ]),
    );
    let mut engine = engine(source.clone());
    let started = engine.apply(&start("controller", "twice"));
    assert!(matches!(started.outcome, Outcome::Ok { .. }));
    assert!(matches!(started.events, [GameEvent::JobStarted(_)]));
    let applied = engine.apply(r#"{"op":"simulation.advance","payload":{"steps":1}}"#);
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    assert_eq!(
        applied
            .events
            .iter()
            .filter_map(|event| {
                if let GameEvent::JobStarted(job) = event {
                    Some(job.owner_item_id.as_str())
                } else {
                    None
                }
            })
            .collect::<Vec<_>>(),
        ["a", "b"],
        "Chebyshev ranks (2,2) before (3,0); the busy nearest candidate still refuses"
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
    assert_eq!(
        (counter(state, "b", "charge"), counter(state, "b", "marks")),
        (200, 0)
    );
    assert_eq!(
        (counter(state, "a", "charge"), counter(state, "c", "charge")),
        (200, 200)
    );
    let newborn = state
        .items
        .iter()
        .find(|item| item.item_uid == "machine" && !["a", "b", "c"].contains(&item.id.as_str()))
        .unwrap();
    assert_eq!(newborn.location.position.x, 0);
    assert_eq!(counter(state, &newborn.id, "charge"), 200);
    assert_eq!(state.jobs.len(), 3);
    assert_eq!(
        state
            .jobs
            .iter()
            .filter(|job| job.remaining_ms == 0)
            .count(),
        2
    );
    let completed = engine.apply(r#"{"op":"simulation.advance","payload":{"steps":1}}"#);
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
    assert_eq!(
        (counter(state, "a", "marks"), counter(state, "b", "marks")),
        (100, 100)
    );
    assert_eq!(state.jobs.len(), 1);
    assert_eq!(state.jobs[0].id, "c-job");

    // Order admits the first ID occurrence, then compares its authored identity.
    // A later matching alias must not expose the first occurrence's missing recipe.
    let config = GameConfig::from_value(source["config"].clone()).unwrap();
    let snapshot: CheckpointState = serde_json::from_value(source["state"].clone()).unwrap();
    let candidate = snapshot
        .items
        .iter()
        .find(|item| item.id == "a")
        .unwrap()
        .clone();
    let mut stale = snapshot.items[0].clone();
    stale.id.clone_from(&candidate.id);
    let mut draft = RuntimeDraft::new(snapshot.clone());
    Rc::make_mut(&mut draft.state.items).insert(0, stale);
    let before = draft.state.clone();
    let order = ResolvedOrder {
        self_item_id: None,
        production_uid: "spend".into(),
        candidates: vec![candidate],
        condition_context_runtime: None,
    };
    let mut identity = RuntimeIdentity::new("first-order");
    identity.begin_replay(Vec::new());
    let status = apply_order(&mut draft, &order, &snapshot, &config, &mut identity).unwrap();
    let OutcomeStatus::Blocked(block) = status else {
        panic!("The captured Order must refuse")
    };
    assert!(
        matches!(&block.reason, OutcomeBlockReason::OrderUnavailable { production_uid } if production_uid == "spend")
    );
    assert_eq!(
        serde_json::to_value(EngineError::from(block)).unwrap()["domainData"],
        json!({})
    );
    assert_eq!(draft.state, before);
    assert!(draft.facts.is_empty());
    assert_eq!(identity.finish_replay().consumed, 0);
}

// A self-ordering zero recipe replaces its paid work only once per frozen Tick cohort.
// Eager completion would recurse or issue multiple identities in the admitting command.
#[test]
fn zero_duration_order_chains_advance_one_job_per_tick_without_recursive_admission() {
    let mut source = source();
    source["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid":"atmosphere:changed","title":"Changed","lighting":{"shadowCapacity":1,"phases":[]}
        }));
    source["config"]["items"]["controller"]["conditions"] = json!([{
        "uid":"old-environment","title":"Old environment","root":{
            "type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":"atmosphere:fixture"
        }
    }]);
    add_line(
        &mut source,
        "cycle",
        json!([
            {"type":"atmosphere","atmosphereUid":"atmosphere:changed","duration":0},
            {"type":"order","target":{"type":"self"},"productionUid":"cycle"},
            {"type":"atmosphere","atmosphereUid":"atmosphere:fixture","duration":0}
        ]),
    );
    source["config"]["items"]["controller"]["production"]["lines"][0]["available"] =
        json!("old-environment");
    let mut engine = engine(source);
    let applied = engine.apply(&start("controller", "cycle"));
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    assert!(matches!(applied.events, [GameEvent::JobStarted(_)]));
    let ready = engine
        .checkpoint()
        .state
        .jobs
        .iter()
        .find(|job| job.owner_item_id == "controller")
        .unwrap();
    assert_eq!((ready.id.as_str(), ready.remaining_ms), ("job:orders:1", 0));
    for sequence in 2..=3 {
        let applied = engine.apply(r#"{"op":"simulation.advance","payload":{"steps":1}}"#);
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
            .find(|job| job.owner_item_id == "controller")
            .unwrap();
        assert_eq!(
            (ready.id.as_str(), ready.remaining_ms),
            (format!("job:orders:{sequence}").as_str(), 0)
        );
    }
}

// Existing one-row worlds cannot distinguish Manhattan from the current TS material order.
// Choosing the wrong stock also destroys the wrong Inventory subtree and changes save truth.
#[test]
fn material_preference_uses_chebyshev_distance_and_cleans_the_selected_inventory() {
    let source: Value = serde_json::from_str(include_str!("material-preference.json")).unwrap();
    let mut oversized = source.clone();
    oversized["config"]["items"]["forge"]["production"]["lines"][0]["input"][0]["quantity"] =
        json!(4_294_967_296_u64);
    let mut oversized = engine(oversized);
    let before = oversized.checkpoint().clone();
    let refused = oversized.apply(&start("owner", "pick"));
    assert!(refused.events.is_empty());
    let Outcome::Error { error } = refused.outcome else {
        panic!("Oversized material demand is unavailable");
    };
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Valid demand needs an ordinary domain refusal");
    };
    let DomainError::LineRunUnavailable {
        owner_item_id,
        production_uid,
        ..
    } = domain.as_ref()
    else {
        panic!("Material shortage refuses Production admission");
    };
    assert_eq!(
        (owner_item_id.as_str(), production_uid.as_str()),
        ("owner", "pick")
    );
    assert_eq!(oversized.checkpoint(), &before);

    let mut engine = engine(source);
    let applied = engine.apply(&start("owner", "pick"));
    assert!(matches!(applied.outcome, Outcome::Ok { .. }));
    let consumed: Vec<_> = applied
        .events
        .iter()
        .filter_map(|event| {
            if let GameEvent::ItemConsumed { source_item_id, .. } = event {
                Some(source_item_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(consumed, ["a"]);
    let state = &engine.checkpoint().state;
    assert_eq!(
        state
            .items
            .iter()
            .map(|item| item.id.as_str())
            .collect::<Vec<_>>(),
        ["owner", "b"]
    );
    assert_eq!(state.space_uid_by_instance.len(), 1);
    assert_eq!(state.jobs.len(), 1);
    assert_eq!(state.jobs[0].remaining_ms, 100);
}
