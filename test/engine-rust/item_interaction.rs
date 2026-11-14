use std::rc::Rc;

use serakki_engine::counter::CounterNumber;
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
use serakki_engine::release_item::{ReleaseNoop, ReleaseResult, release};
use serakki_engine::runtime_identity::RuntimeIdentity;
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};

fn fixture() -> (Value, Checkpoint) {
    let source: Value = serde_json::from_str(include_str!("move-drop.json"))
        .expect("Synthetic Move/Drop fixture must be JSON");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic Move/Drop State must decode");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (
        source["config"].clone(),
        Checkpoint {
            sequence: 12,
            state,
        },
    )
}

fn owner<'a>(state: &'a CheckpointState, id: &str) -> &'a RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Synthetic gesture participant must remain live")
}

fn reference(state: &CheckpointState, id: &str) -> BoardItemReference {
    let item = owner(state, id);
    BoardItemReference {
        item_id: item.id.clone(),
        item_uid: item.item_uid.clone(),
        location: item.location.clone(),
    }
}

fn command(value: Value) -> DropCommand {
    serde_json::from_value(value).expect("Synthetic Drop command must decode")
}

fn acquire(
    runtime: &mut Runtime,
    reference: &BoardItemReference,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> ItemHold {
    let result = runtime
        .transact(config, |_, draft, _| hold(draft, reference, identity))
        .expect("Synthetic gesture acquisition must have no unexpected failure");
    let HoldResult::Held(hold) = result else {
        panic!("Synthetic gesture source must admit its hold");
    };
    hold
}

fn execute(
    runtime: &mut Runtime,
    command: &DropCommand,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<DropResult, EngineError> {
    runtime.transact(config, |_, draft, _| drop(draft, command, config, identity))
}

// Existing Move tests inject a hold directly. The missing native lifecycle proof is that
// failed drops retain it and delayed cancellation cannot revoke a successor's ownership.
#[test]
fn exact_hold_lifecycle_preserves_identity_and_survives_rejected_drop_cleanup() {
    let (source, mut initial) = fixture();
    let config = GameConfig::from_value(source).unwrap();
    initial.state.current_space = r#"["global","remote"]"#.into();
    let captured = reference(&initial.state, "mover");
    let original = owner(&initial.state, "mover").clone();
    let mut runtime = Runtime::new(initial, "holds").unwrap();
    let mut identity = RuntimeIdentity::new("holds");
    let first = acquire(&mut runtime, &captured, &config, &mut identity);
    assert_eq!(first.hold_id, "item-hold:holds:1");
    assert_eq!(
        owner(&runtime.checkpoint().state, "mover").revision,
        original.revision
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, "mover").location,
        original.location
    );
    assert!(runtime.events().is_empty());
    let held = runtime.checkpoint().clone();
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _| hold(draft, &captured, &mut identity))
            .unwrap(),
        HoldResult::Unavailable(HoldUnavailable::AlreadyHeld {
            hold_id: first.hold_id.clone()
        })
    );
    let ignored = command(json!({
        "kind":"exact", "source":{"itemId":"mover","revision":"stale","location":captured.location},
        "itemHoldId":first.hold_id,
        "target":{"kind":"slot","location":captured.location,"occupant":null}
    }));
    let occupied = command(json!({
        "kind":"semantic", "source":{"itemId":"mover","itemUid":"mover","location":captured.location},
        "itemHoldId":first.hold_id,
        "target":{"kind":"slot","location":owner(&held.state,"goal").location,"occupant":null}
    }));
    assert!(matches!(
        execute(&mut runtime, &occupied, &config, &mut identity).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::Occupied,
            ..
        }
    ));
    assert!(
        owner(&runtime.checkpoint().state, "mover")
            .item_hold_id
            .is_none()
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, "mover").location,
        captured.location
    );
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _| Ok(release(draft, &first)))
            .unwrap(),
        ReleaseResult::Noop(ReleaseNoop::AlreadyReleased)
    );
    let second = acquire(&mut runtime, &captured, &config, &mut identity);
    assert_eq!(second.hold_id, "item-hold:holds:2");
    let successor = runtime.checkpoint().clone();
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _| Ok(release(draft, &first)))
            .unwrap(),
        ReleaseResult::Noop(ReleaseNoop::SuccessorOwnsHold {
            hold_id: second.hold_id.clone()
        })
    );
    assert!(matches!(
        execute(&mut runtime, &ignored, &config, &mut identity).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::StaleSource,
            ..
        }
    ));
    assert_eq!(runtime.checkpoint(), &successor);
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _| Ok(release(draft, &second)))
            .unwrap(),
        ReleaseResult::Released
    );
    let after = owner(&runtime.checkpoint().state, "mover");
    assert_eq!(after, &original);
    assert_eq!(identity.issue().unwrap(), "holds:3");
}

// The TS result union does not prove native direct admission or its two-revision Swap.
// A busy producer retains paid work while moving; explicit cheat removal aborts it without outputs.
#[test]
fn semantic_move_and_exact_swap_return_canonical_actors_without_restarting_paid_work() {
    let (source, initial) = fixture();
    let config = GameConfig::from_value(source).unwrap();
    let captured = reference(&initial.state, "mover");
    let target = owner(&initial.state, "carrier").clone();
    let jobs = initial.state.jobs.clone();
    let mut runtime = Runtime::new(initial.clone(), "drops").unwrap();
    let mut identity = RuntimeIdentity::new("drops");
    runtime
        .transact(&config, |_, draft, _| {
            Rc::make_mut(&mut draft.state.items)
                .iter_mut()
                .find(|item| item.id == "mover")
                .unwrap()
                .revision = "revision:counter-change".into();
            Ok(())
        })
        .unwrap();
    let destination = BoardLocation {
        position: Position { x: 2, y: 1 },
        ..captured.location.clone()
    };
    let exact = command(json!({
        "kind":"exact", "source":{"itemId":"mover","revision":"revision:mover","location":captured.location},
        "target":{"kind":"slot","location":destination,"occupant":null}
    }));
    let before = runtime.checkpoint().clone();
    assert!(matches!(
        execute(&mut runtime, &exact, &config, &mut identity).unwrap(),
        DropResult::Reject {
            reason: DropRejectedReason::StaleSource,
            ..
        }
    ));
    assert_eq!(runtime.checkpoint(), &before);
    let semantic = command(json!({
        "kind":"semantic", "source":{"itemId":"mover","itemUid":"mover","location":captured.location},
        "target":{"kind":"slot","location":destination,"occupant":null}
    }));
    let moved = execute(&mut runtime, &semantic, &config, &mut identity).unwrap();
    assert_eq!(
        serde_json::to_value(moved).unwrap(),
        json!({
            "kind":"move","itemId":"mover","revision":"revision:drops:1",
            "previousLocation":captured.location,"location":destination
        })
    );
    assert!(
        matches!(runtime.events(), [GameEvent::ItemPlaced { item_id, .. }] if item_id == "mover")
    );
    let swap = command(json!({
        "kind":"exact", "source":{"itemId":"mover","revision":"revision:drops:1","location":destination},
        "target":{"kind":"slot","location":target.location,"occupant":{"itemId":"carrier","revision":target.revision}}
    }));
    let result = execute(&mut runtime, &swap, &config, &mut identity).unwrap();
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({
            "kind":"swap",
            "source":{"itemId":"mover","revision":"revision:drops:2","previousLocation":destination,"location":target.location},
            "target":{"itemId":"carrier","revision":"revision:drops:3","previousLocation":target.location,"location":destination}
        })
    );
    assert_eq!(runtime.checkpoint().state.jobs, jobs);
    let carrier = owner(&runtime.checkpoint().state, "carrier");
    assert_eq!(carrier.counters, target.counters);
    assert_eq!(carrier.inventories, target.inventories);
    assert!(
        matches!(runtime.events(), [GameEvent::ItemSwapped { source_item_id,target_item_id,.. }]
        if source_item_id == "mover" && target_item_id == "carrier")
    );
    let before = runtime.checkpoint().clone();
    let reference = ItemCommandReference::Exact(ExactItemReference {
        item_id: carrier.id.clone(),
        revision: carrier.revision.clone(),
    });
    let refused = runtime
        .transact(&config, |_, draft, _| {
            serakki_engine::cheat_remove::remove(draft, &reference, &config, false)
        })
        .unwrap_err();
    assert_eq!(
        serde_json::to_value(&refused).unwrap()["domainData"],
        json!({})
    );
    assert!(
        matches!(refused.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::CheatModeDisabled { .. }))
    );
    assert_eq!(runtime.checkpoint(), &before);
    let removed = runtime
        .transact(&config, |_, draft, _| {
            serakki_engine::cheat_remove::remove(draft, &reference, &config, true)
        })
        .unwrap();
    assert_eq!(removed.id, "carrier");
    assert!(
        !runtime
            .checkpoint()
            .state
            .items
            .iter()
            .any(|item| item.id == "carrier")
    );
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert!(
        !runtime
            .checkpoint()
            .state
            .space_uid_by_instance
            .contains_key(r#"["inventory","carrier","room"]"#)
    );
    assert!(runtime.events().iter().any(|event| matches!(event,
        GameEvent::JobAborted { job, reason } if job.job_id == "carrier-job" && reason == "owner-removed"
    )));
    assert!(!runtime.events().iter().any(|event| matches!(
        event,
        GameEvent::JobCompleted(_) | GameEvent::ItemSpawned { .. }
    )));

    // Identity matches first; a live hold then takes precedence over stale locations
    // for either participant, for both exact tools and semantic player intent.
    for held_id in ["mover", "carrier"] {
        for kind in ["exact", "semantic"] {
            let mut probe = initial.clone();
            Rc::make_mut(&mut probe.state.items)
                .iter_mut()
                .find(|item| item.id == held_id)
                .unwrap()
                .item_hold_id = Some("owned-elsewhere".into());
            let source = owner(&probe.state, "mover");
            let target = owner(&probe.state, "carrier");
            let mut source_reference = json!({"itemId":source.id,"location":source.location});
            let mut target_reference = json!({"itemId":target.id});
            if kind == "exact" {
                source_reference["revision"] = json!(source.revision);
                target_reference["revision"] = json!(target.revision);
            } else {
                source_reference["itemUid"] = json!(source.item_uid);
                target_reference["itemUid"] = json!(target.item_uid);
            }
            let mut location = serde_json::to_value(&target.location).unwrap();
            if held_id == "mover" {
                source_reference["location"]["position"] = json!({"x":63,"y":63});
            } else {
                location["position"] = json!({"x":63,"y":63});
            }
            let command = command(
                json!({"kind":kind,"source":source_reference,"target":{"kind":"slot","location":location,"occupant":target_reference}}),
            );
            let mut runtime = Runtime::new(probe.clone(), "precedence").unwrap();
            identity.begin_replay(Vec::new());
            assert!(matches!(
                execute(&mut runtime, &command, &config, &mut identity).unwrap(),
                DropResult::Reject {
                    reason: DropRejectedReason::Blocked,
                    ..
                }
            ));
            assert_eq!(runtime.checkpoint(), &probe);
            assert!(runtime.events().is_empty());
            assert_eq!(identity.finish_replay().consumed, 0);
        }
    }
}

// The native Apply implementation already owns branch semantics. Its direct drop caller
// still needs proof that successful contact releases its hold and every rejection stays atomic.
#[test]
fn held_selected_interaction_rejects_without_swap_then_releases_its_hold() {
    let (source, initial) = fixture();
    let config = GameConfig::from_value(source.clone()).unwrap();
    let captured = reference(&initial.state, "mover");
    let target = owner(&initial.state, "goal").clone();
    let mut runtime = Runtime::new(initial, "interaction").unwrap();
    let mut identity = RuntimeIdentity::new("interaction");
    let hold = acquire(&mut runtime, &captured, &config, &mut identity);
    let command = command(json!({
        "kind":"semantic", "source":{"itemId":"mover","itemUid":"mover","location":captured.location},
        "itemHoldId":hold.hold_id,
        "target":{"kind":"slot","location":target.location,"occupant":{"itemId":"goal","itemUid":"contact"}}
    }));
    let before = runtime.checkpoint().clone();
    assert_eq!(
        serde_json::to_value(execute(&mut runtime, &command, &config, &mut identity).unwrap())
            .unwrap(),
        json!({"kind":"reject","reason":"blocked","itemId":"mover","targetItemId":"goal"})
    );
    let mut expected = before.state.clone();
    Rc::make_mut(&mut expected.items)
        .iter_mut()
        .find(|item| item.id == "mover")
        .unwrap()
        .item_hold_id = None;
    assert_eq!(runtime.checkpoint().state, expected);
    assert!(runtime.events().is_empty());
    let mut command = command;
    match &mut command {
        DropCommand::Semantic { item_hold_id, .. } | DropCommand::Exact { item_hold_id, .. } => {
            *item_hold_id = None
        }
    }
    runtime
        .transact(&config, |_, draft, _| {
            let mover = Rc::make_mut(&mut draft.state.items)
                .iter_mut()
                .find(|item| item.id == "mover")
                .unwrap();
            mover
                .counters
                .as_mut()
                .unwrap()
                .get_mut("gate")
                .unwrap()
                .value = CounterNumber::from_hundredths(100).unwrap();
            mover.revision = "revision:gate-change".into();
            Ok(())
        })
        .unwrap();
    let ready = runtime.checkpoint().clone();
    let mut invalid_source = source;
    invalid_source["items"]["mover"]["interactions"][0]["dragged"]["available"] =
        json!("missing-condition");
    let invalid = GameConfig::from_value(invalid_source).unwrap();
    let failure = execute(&mut runtime, &command, &invalid, &mut identity).unwrap_err();
    assert!(matches!(&failure.kind, ErrorKind::Domain(error)
        if matches!(error.as_ref(), DomainError::ConditionEvaluation { .. })));
    assert_eq!(runtime.checkpoint(), &ready);
    let result = execute(&mut runtime, &command, &config, &mut identity).unwrap();
    let mover = owner(&runtime.checkpoint().state, "mover");
    assert_eq!(mover.location, captured.location);
    assert!(mover.item_hold_id.is_none());
    assert_eq!(mover.interaction_sequence, Some(1));
    assert_eq!(
        mover.counters.as_ref().unwrap()["hits"].value.hundredths(),
        200
    );
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({
            "kind":"interaction","interactionUid":"first","on":"apply",
            "source":{"itemId":"mover","previousRevision":"revision:gate-change","previousLocation":captured.location,
                "current":{"itemId":"mover","itemUid":"mover","revision":mover.revision,"location":mover.location}},
            "target":{"itemId":"goal","itemUid":"contact","previousRevision":target.revision,"previousLocation":target.location,
                "current":{"itemId":"goal","itemUid":"contact","revision":target.revision,"location":target.location}}
        })
    );
    assert!(
        matches!(runtime.events().first(), Some(GameEvent::ItemInteracted { interaction_uid,.. }) if interaction_uid == "first")
    );
    assert!(
        !runtime.events().iter().any(
            |event| matches!(event, GameEvent::ItemMoved { item_id,.. } if item_id == "mover")
        )
    );
}
