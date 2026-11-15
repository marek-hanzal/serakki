use serakki_engine::drop_command::DropCommand;
use serakki_engine::drop_item::drop;
use serakki_engine::drop_result::{DropRejectedReason, DropResult};
use serakki_engine::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::Runtime;
use serakki_engine::hold_item::{HoldResult, HoldUnavailable, hold};
use serakki_engine::item_hold::ItemHold;
use serakki_engine::item_location::{BoardLocation, Position};
use serakki_engine::item_reference::{
    BoardItemReference, ExactItemReference, ItemCommandReference,
};
use serakki_engine::outcome::apply_outcome_plan;
use serakki_engine::outcome_program::OutputTable;
use serakki_engine::release_item::{ReleaseNoop, ReleaseResult, release};
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};
use std::rc::Rc;
#[path = "fixture.rs"]
mod fixture;
fn source() -> (Value, Checkpoint) {
    let value: Value = serde_json::from_str(include_str!("move-drop.json"))
        .expect("Gesture fixture and numeric checkpoint decode");
    (
        value["config"].clone(),
        serde_json::from_value(value["checkpoint"].clone())
            .expect("Gesture fixture and numeric checkpoint decode"),
    )
}
fn owner(state: &CheckpointState, id: u64) -> &RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Expected gesture participant remains live")
}
fn reference(state: &CheckpointState, id: u64) -> BoardItemReference {
    let item = owner(state, id);
    BoardItemReference {
        item_id: item.id,
        item_uid: item.item_uid,
        location: item.location.clone(),
    }
}
fn command(value: Value) -> DropCommand {
    serde_json::from_value(value).expect("Current numeric DropCommand decodes")
}
fn acquire(runtime: &mut Runtime, reference: &BoardItemReference, config: &GameConfig) -> ItemHold {
    let HoldResult::Held(held) = runtime
        .transact(config, |_, draft, _, identity| {
            hold(draft, reference, identity)
        })
        .expect("Exact Item hold admission succeeds")
    else {
        panic!("Gesture must acquire its source")
    };
    held
}
fn execute(
    runtime: &mut Runtime,
    command: &DropCommand,
    config: &GameConfig,
) -> Result<DropResult, EngineError> {
    runtime.transact(config, |_, draft, random, identity| {
        drop(draft, command, config, identity, random)
    })
}
fn enable(runtime: &mut Runtime, config: &GameConfig) {
    let plan: OutputTable = serde_json::from_value(
        json!({"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":1}]}),
    )
    .expect("Gesture setup Counter plan admits and settles");
    runtime
        .transact(config, |before, draft, random, identity| {
            apply_outcome_plan(
                draft,
                before,
                owner(before, 13),
                &plan,
                config,
                identity,
                random,
            )
        })
        .expect("Gesture setup Counter plan admits and settles");
}

#[test]
fn exact_hold_lifecycle_preserves_identity_and_survives_rejected_drop_cleanup() {
    let (source, mut initial) = source();
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    initial.state.current_space = 2;
    let captured = reference(&initial.state, 13);
    let original = owner(&initial.state, 13).clone();
    let mut runtime = Runtime::new(initial).unwrap();
    let first = acquire(&mut runtime, &captured, &config);
    assert_eq!(first.hold_id, 18);
    assert_eq!(
        owner(&runtime.checkpoint().state, 13).revision,
        original.revision
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, 13).location,
        original.location
    );
    assert!(runtime.events().is_empty());
    let held = runtime.checkpoint().clone();
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _, identity| hold(
                draft, &captured, identity
            ))
            .unwrap(),
        HoldResult::Unavailable(HoldUnavailable::AlreadyHeld {
            hold_id: first.hold_id
        })
    );
    let ignored = command(
        json!({"kind":"exact","source":{"itemId":13,"revision":9999,"location":captured.location},"itemHoldId":first.hold_id,"target":{"kind":"slot","location":captured.location,"occupant":null}}),
    );
    let occupied = command(
        json!({"kind":"semantic","source":{"itemId":13,"itemUid":14,"location":captured.location},"itemHoldId":first.hold_id,"target":{"kind":"slot","location":owner(&held.state,9).location,"occupant":null}}),
    );
    assert!(matches!(
        execute(&mut runtime, &occupied, &config).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::Occupied,
            ..
        }
    ));
    assert!(
        owner(&runtime.checkpoint().state, 13)
            .item_hold_id
            .is_none()
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, 13).location,
        captured.location
    );
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _, _| Ok(release(draft, &first)))
            .unwrap(),
        ReleaseResult::Noop(ReleaseNoop::AlreadyReleased)
    );
    let second = acquire(&mut runtime, &captured, &config);
    assert_eq!(second.hold_id, 19);
    let successor = runtime.checkpoint().clone();
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _, _| Ok(release(draft, &first)))
            .unwrap(),
        ReleaseResult::Noop(ReleaseNoop::SuccessorOwnsHold {
            hold_id: second.hold_id
        })
    );
    assert!(matches!(
        execute(&mut runtime, &ignored, &config).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::StaleSource,
            ..
        }
    ));
    assert_eq!(runtime.checkpoint(), &successor);
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _, _| Ok(release(draft, &second)))
            .unwrap(),
        ReleaseResult::Released
    );
    assert_eq!(owner(&runtime.checkpoint().state, 13), &original);
    assert_eq!(runtime.checkpoint().identity_cursor, 19);
}

#[test]
fn semantic_move_and_exact_swap_return_canonical_actors_without_restarting_paid_work() {
    let (source, initial) = source();
    let config = GameConfig::from_value(fixture::core(source)).unwrap();
    let captured = reference(&initial.state, 13);
    let target = owner(&initial.state, 5).clone();
    let jobs = initial.state.jobs.clone();
    let spaces = initial.state.spaces.clone();
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    enable(&mut runtime, &config);
    let destination = BoardLocation {
        position: Position { x: 2, y: 1 },
        ..captured.location.clone()
    };
    let exact = command(
        json!({"kind":"exact","source":{"itemId":13,"revision":14,"location":captured.location},"target":{"kind":"slot","location":destination,"occupant":null}}),
    );
    let before = runtime.checkpoint().clone();
    assert!(matches!(
        execute(&mut runtime, &exact, &config).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::StaleSource,
            ..
        }
    ));
    assert_eq!(runtime.checkpoint(), &before);
    let semantic = command(
        json!({"kind":"semantic","source":{"itemId":13,"itemUid":14,"location":captured.location},"target":{"kind":"slot","location":destination,"occupant":null}}),
    );
    assert_eq!(
        serde_json::to_value(execute(&mut runtime, &semantic, &config).unwrap()).unwrap(),
        json!({"kind":"move","itemId":13,"revision":19,"previousLocation":captured.location,"location":destination})
    );
    assert!(matches!(
        runtime.events(),
        [GameEvent::ItemPlaced { item_id: 13, .. }]
    ));
    let swap = command(
        json!({"kind":"exact","source":{"itemId":13,"revision":19,"location":destination},"target":{"kind":"slot","location":target.location,"occupant":{"itemId":5,"revision":target.revision}}}),
    );
    assert_eq!(
        serde_json::to_value(execute(&mut runtime, &swap, &config).unwrap()).unwrap(),
        json!({"kind":"swap","source":{"itemId":13,"revision":20,"previousLocation":destination,"location":target.location},"target":{"itemId":5,"revision":21,"previousLocation":target.location,"location":destination}})
    );
    assert_eq!(runtime.checkpoint().state.jobs, jobs);
    assert_eq!(runtime.checkpoint().state.spaces, spaces);
    assert_eq!(
        owner(&runtime.checkpoint().state, 5).counters,
        target.counters
    );
    assert!(matches!(
        runtime.events(),
        [GameEvent::ItemSwapped {
            source_item_id: 13,
            target_item_id: 5,
            ..
        }]
    ));
    let before = runtime.checkpoint().clone();
    let reference = ItemCommandReference::Exact(ExactItemReference {
        item_id: 5,
        revision: 21,
    });
    let refused = runtime
        .transact(&config, |_, draft, _, _| {
            serakki_engine::cheat_remove::remove(draft, &reference, &config, false)
        })
        .unwrap_err();
    assert!(
        matches!(refused.kind,ErrorKind::Domain(domain)if matches!(domain.as_ref(),DomainError::CheatModeDisabled{..}))
    );
    assert_eq!(runtime.checkpoint(), &before);
    let removed = runtime
        .transact(&config, |_, draft, _, _| {
            serakki_engine::cheat_remove::remove(draft, &reference, &config, true)
        })
        .unwrap();
    assert_eq!(removed.id, 5);
    assert!(
        !runtime
            .checkpoint()
            .state
            .items
            .iter()
            .any(|item| item.id == 5)
    );
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert!(!runtime.checkpoint().state.contains_space(&3));
    assert!(!runtime.checkpoint().state.contains_space(&4));
    assert!(runtime.events().iter().any(|event|matches!(event,GameEvent::JobAborted{job,reason}if job.job_id==17&&reason=="owner-removed")));
    assert!(!runtime.events().iter().any(|event| matches!(
        event,
        GameEvent::JobCompleted(_) | GameEvent::ItemSpawned { .. }
    )));
    for held_id in [13, 5] {
        for kind in ["exact", "semantic"] {
            let mut probe = initial.clone();
            probe.identity_cursor += 1;
            let held_token = probe.identity_cursor;
            Rc::make_mut(&mut probe.state.items)
                .iter_mut()
                .find(|item| item.id == held_id)
                .unwrap()
                .item_hold_id = Some(held_token);
            let source = owner(&probe.state, 13);
            let target = owner(&probe.state, 5);
            let mut source_ref = json!({"itemId":source.id,"location":source.location});
            let mut target_ref = json!({"itemId":target.id});
            if kind == "exact" {
                source_ref["revision"] = json!(source.revision);
                target_ref["revision"] = json!(target.revision);
            } else {
                source_ref["itemUid"] = json!(source.item_uid);
                target_ref["itemUid"] = json!(target.item_uid);
            }
            let mut location = serde_json::to_value(&target.location).unwrap();
            if held_id == 13 {
                source_ref["location"]["position"] = json!({"x":63,"y":63});
            } else {
                location["position"] = json!({"x":63,"y":63});
            }
            let intent = command(
                json!({"kind":kind,"source":source_ref,"target":{"kind":"slot","location":location,"occupant":target_ref}}),
            );
            let mut runtime = Runtime::new(probe.clone()).unwrap();
            assert!(matches!(
                execute(&mut runtime, &intent, &config).unwrap(),
                DropResult::Reject {
                    reason: DropRejectedReason::Blocked,
                    ..
                }
            ));
            assert_eq!(runtime.checkpoint(), &probe);
            assert!(runtime.events().is_empty());
        }
    }
}

// Ordinary refusal releases the owned hold but discards an already accepted
// Counter branch. A typed preparation error instead rolls back the whole write,
// retaining that exact hold, world and RNG for a valid subsequent attempt.
#[test]
fn held_selected_interaction_rejects_without_swap_then_releases_its_hold() {
    let (source, initial) = source();
    let config = GameConfig::from_value(fixture::core(source.clone())).unwrap();
    let captured = reference(&initial.state, 13);
    let target = owner(&initial.state, 9).clone();
    let mut runtime = Runtime::new(initial).unwrap();
    let first = acquire(&mut runtime, &captured, &config);
    let mut intent = command(
        json!({"kind":"semantic","source":{"itemId":13,"itemUid":14,"location":captured.location},"itemHoldId":first.hold_id,"target":{"kind":"slot","location":target.location,"occupant":{"itemId":9,"itemUid":19}}}),
    );
    let before = runtime.checkpoint().clone();
    assert_eq!(
        serde_json::to_value(execute(&mut runtime, &intent, &config).unwrap()).unwrap(),
        json!({"kind":"reject","reason":"blocked","itemId":13,"targetItemId":9})
    );
    let mut expected = before.state.clone();
    Rc::make_mut(&mut expected.items)
        .iter_mut()
        .find(|item| item.id == 13)
        .unwrap()
        .item_hold_id = None;
    assert_eq!(runtime.checkpoint().state, expected);
    assert!(runtime.events().is_empty());
    enable(&mut runtime, &config);
    let second = acquire(&mut runtime, &captured, &config);
    match &mut intent {
        DropCommand::Semantic { item_hold_id, .. } | DropCommand::Exact { item_hold_id, .. } => {
            *item_hold_id = Some(second.hold_id)
        }
    }
    let ready = runtime.checkpoint().clone();
    let mut invalid_source = source.clone();
    invalid_source["items"]["14"]["interactions"][0]["dragged"]["available"] = json!(9997);
    let invalid = GameConfig::from_value(fixture::core(invalid_source)).unwrap();
    let failure = execute(&mut runtime, &intent, &invalid).unwrap_err();
    assert!(
        matches!(failure.kind,ErrorKind::Domain(error)if matches!(error.as_ref(),DomainError::ConditionEvaluation{..}))
    );
    assert_eq!(runtime.checkpoint(), &ready);
    let mut illegal_source = source.clone();
    illegal_source["items"]["14"]["interactions"][0]["dragged"]["outcome"] =
        json!([{"type":"move"}]);
    let illegal = GameConfig::from_value(fixture::core(illegal_source)).unwrap();
    assert_eq!(
        execute(&mut runtime, &intent, &illegal).unwrap_err().kind,
        ErrorKind::InvalidRuntime
    );
    assert_eq!(runtime.checkpoint(), &ready);
    let mut late_source = source;
    late_source["items"]["14"]["interactions"][0]["receiver"] = json!({"type":"sequence","outcome":[{"type":"item","subject":"item","itemUid":23,"quantity":{"min":64,"max":64},"placement":"drop"}]});
    let late = GameConfig::from_value(fixture::core(late_source)).unwrap();
    assert!(matches!(
        execute(&mut runtime, &intent, &late).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::Blocked,
            ..
        }
    ));
    let mut released = ready.state.clone();
    Rc::make_mut(&mut released.items)
        .iter_mut()
        .find(|item| item.id == 13)
        .unwrap()
        .item_hold_id = None;
    assert_eq!(runtime.checkpoint().state, released);
    assert_eq!(
        runtime.checkpoint().identity_cursor,
        ready.identity_cursor + 3
    );
    assert_eq!(runtime.checkpoint().random, ready.random);
    assert!(runtime.events().is_empty());
    let third = acquire(&mut runtime, &captured, &config);
    match &mut intent {
        DropCommand::Semantic { item_hold_id, .. } | DropCommand::Exact { item_hold_id, .. } => {
            *item_hold_id = Some(third.hold_id)
        }
    }
    let previous_revision = owner(&runtime.checkpoint().state, 13).revision;
    let result = execute(&mut runtime, &intent, &config).unwrap();
    let mover = owner(&runtime.checkpoint().state, 13);
    assert_eq!(mover.location, captured.location);
    assert!(mover.item_hold_id.is_none());
    assert_eq!(mover.counters.as_ref().unwrap()[&2].value.hundredths(), 200);
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({"kind":"interaction","interactionUid":16,"on":"apply",
        "source":{"itemId":13,"previousRevision":previous_revision,"previousLocation":captured.location,"current":{"itemId":13,"itemUid":14,"revision":mover.revision,"location":mover.location}},
        "target":{"itemId":9,"itemUid":19,"previousRevision":target.revision,"previousLocation":target.location,"current":{"itemId":9,"itemUid":19,"revision":target.revision,"location":target.location}}})
    );
    assert!(matches!(
        runtime.events().first(),
        Some(GameEvent::ItemInteracted {
            interaction_uid: 16,
            ..
        })
    ));
    assert!(
        !runtime
            .events()
            .iter()
            .any(|event| matches!(event, GameEvent::ItemMoved { item_id: 13, .. }))
    );
}
