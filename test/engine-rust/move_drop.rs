use std::rc::Rc;

use serakki_engine::board_geometry::BoardGeometry;
use serakki_engine::counter::CounterNumber;
use serakki_engine::drop_outcome::{ItemDropApply, apply_item, apply_self, relocate_exact};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_random::SeededRandom;
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::interaction_failure::InteractionFailure;
use serakki_engine::item_location::{BoardLocation, Position};
use serakki_engine::item_query::Selector;
use serakki_engine::move_failure::MoveFailure;
use serakki_engine::move_outcome::apply as apply_move;
use serakki_engine::move_path::{MoveGoal, MovePlan, MoveTarget, read_move_path};
use serakki_engine::outcome_attempt::attempt;
use serakki_engine::outcome_result::{OutcomeBlockReason, OutcomeStatus};
use serakki_engine::prepared_outcome::{
    DropDestination, Placement, ResolvedItemDrop, ResolvedMove, ResolvedSelfDrop,
};
use serakki_engine::runtime_identity::{IdentityReplayStatus, RuntimeIdentity};
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;
const FRESH: &str = r#"["global","fresh"]"#;
const ROOM: &str = r#"["inventory","carrier","room"]"#;

fn fixture() -> (Value, Checkpoint) {
    let source: Value = serde_json::from_str(include_str!("move-drop.json"))
        .expect("Synthetic Move/Drop fixture must be valid JSON");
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
        .expect("Expected Move/Drop owner must remain alive")
}

fn set_counter(checkpoint: &mut Checkpoint, id: &str, uid: &str, value: i64) {
    Rc::make_mut(&mut checkpoint.state.items)
        .iter_mut()
        .find(|item| item.id == id)
        .expect("Synthetic Move/Drop Counter owner must exist")
        .counters
        .as_mut()
        .expect("Synthetic Move/Drop owner must have Counters")
        .get_mut(uid)
        .expect("Synthetic Move/Drop Counter must exist")
        .value = CounterNumber::from_hundredths(value)
        .expect("Synthetic Move/Drop Counter value must fit the technical bound");
}

fn value(item: &RuntimeItem, uid: &str) -> i64 {
    item.counters
        .as_ref()
        .expect("Synthetic Move/Drop owner must have Counters")[uid]
        .value
        .hundredths()
}

fn run(
    runtime: &mut Runtime,
    owner_id: &str,
    outcomes: Vec<Value>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) {
    runtime
        .transact(config, |_, draft, _| {
            let owner_index = draft
                .state
                .items
                .iter()
                .position(|item| item.id == owner_id)
                .expect("Synthetic Move/Drop owner must exist");
            attempt(
                draft,
                owner_index,
                &json!({ "type": "sequence", "outcome": outcomes }),
                None,
                "move-drop-proof",
                config,
                identity,
            )
        })
        .expect("Synthetic Move/Drop attempt must complete without a hard failure")
}

fn move_to(item_uid: &str) -> Value {
    json!({ "type": "move", "target": { "type": "item", "itemUid": item_uid } })
}

fn drop_parcel(quantity: u64) -> Value {
    json!({ "type": "item", "subject": "item", "itemUid": "parcel", "placement": "random",
        "quantity": { "min": quantity, "max": quantity } })
}

// Existing TS route proofs do not execute Rust's BFS or its diagonal corner admission.
#[test]
fn routing_uses_reachable_endpoints_row_ties_and_free_orthogonal_corners() {
    let position = |x, y| Position { x, y };
    let geometry = BoardGeometry {
        width: 7,
        height: 9,
        mask: [
            (1, 3),
            (2, 3),
            (3, 3),
            (1, 4),
            (3, 4),
            (1, 5),
            (2, 5),
            (3, 5),
        ]
        .map(|(x, y)| position(x, y))
        .to_vec(),
    };
    let targets = vec![
        MoveTarget {
            item_id: "lower".into(),
            position: position(6, 6),
        },
        MoveTarget {
            item_id: "sealed".into(),
            position: position(2, 4),
        },
        MoveTarget {
            item_id: "upper".into(),
            position: position(6, 2),
        },
    ];
    let claims: Vec<_> = targets
        .iter()
        .map(|target| target.position.clone())
        .collect();
    let MovePlan::Target {
        step,
        target_item_id,
        distance,
        ..
    } = read_move_path(
        &geometry,
        &position(0, 4),
        &claims,
        MoveGoal::Nearest { targets: &targets },
    )
    else {
        panic!("Expected reachable upper target");
    };
    assert_eq!((target_item_id.as_str(), distance), ("upper", 8));
    assert_eq!(step.position, position(0, 3));
    assert_eq!(step.contact_item_id, None);
    let geometry = BoardGeometry {
        width: 2,
        height: 2,
        mask: vec![position(0, 1)],
    };
    let targets = [MoveTarget {
        item_id: "target".into(),
        position: position(1, 1),
    }];
    assert!(matches!(
        read_move_path(
            &geometry,
            &position(0, 0),
            &[position(1, 1), position(1, 0)],
            MoveGoal::Nearest { targets: &targets }
        ),
        MovePlan::Blocked { .. }
    ));
    let MovePlan::Target { step, distance, .. } = read_move_path(
        &geometry,
        &position(0, 0),
        &[position(1, 1)],
        MoveGoal::Nearest { targets: &targets },
    ) else {
        panic!("Expected open orthogonal route");
    };
    assert_eq!(step.position, position(1, 0));
    assert_eq!(distance, 2);

    let MovePlan::Wander { steps, .. } = read_move_path(
        &BoardGeometry {
            mask: Vec::new(),
            ..geometry
        },
        &position(0, 0),
        &[position(1, 1)],
        MoveGoal::Wander { contacts: &targets },
    ) else {
        panic!("Expected the legal Wander neighborhood");
    };
    assert_eq!(
        steps
            .iter()
            .map(|step| (step.position.clone(), step.contact_item_id.as_deref()))
            .collect::<Vec<_>>(),
        [
            (position(1, 0), None),
            (position(0, 1), None),
            (position(1, 1), Some("target")),
        ]
    );
}

// Protect the independent Rust transaction and contact wiring, not merely selector matching.
#[test]
fn move_requeries_then_rolls_back_blocked_tails_and_settles_selected_contact() {
    let (source, initial) = fixture();
    let config = GameConfig::from_value(source).unwrap();
    let mut identity = RuntimeIdentity::new("move");
    let mut runtime = Runtime::new(initial, "move-seed").unwrap();
    run(
        &mut runtime,
        "mover",
        vec![move_to("contact")],
        &config,
        &mut identity,
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, "mover")
            .location
            .position,
        Position { x: 1, y: 0 }
    );
    run(
        &mut runtime,
        "mover",
        vec![move_to("carrier")],
        &config,
        &mut identity,
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, "mover")
            .location
            .position,
        Position { x: 2, y: 1 }
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, "remote-goal")
            .location
            .space,
        REMOTE
    );
    let before = runtime.checkpoint().clone();
    let events = runtime.events().to_vec();
    run(
        &mut runtime,
        "mover",
        vec![move_to("contact"), drop_parcel(4_294_967_296)],
        &config,
        &mut identity,
    );
    assert_eq!(runtime.checkpoint(), &before);
    assert_eq!(runtime.events(), events);
    assert_eq!(identity.issue().unwrap(), "move:4");

    let mut held = before.clone();
    Rc::make_mut(&mut held.state.items)
        .iter_mut()
        .find(|item| item.id == "mover")
        .unwrap()
        .item_hold_id = Some("drag".into());
    let held_before = held.clone();
    let mut held = Runtime::new(held, "move-seed").unwrap();
    let mut random = SeededRandom::new("held");
    let untouched = random.clone();
    let movement = ResolvedMove {
        owner_item_id: "mover".into(),
        owner_item_uid: "mover".into(),
        target: Some(Selector::Any),
    };
    assert!(
        held.transact(&config, |pinned, draft, _| apply_move(
            draft,
            &movement,
            pinned,
            &config,
            &mut identity,
            &mut random,
            &mut 128
        ))
        .is_err()
    );
    assert_eq!(random, untouched);
    assert_eq!(held.checkpoint(), &held_before);

    let mut adjacent = before;
    Rc::make_mut(&mut adjacent.state.items)
        .iter_mut()
        .find(|item| item.id == "mover")
        .unwrap()
        .location
        .position = Position { x: 3, y: 1 };
    let mut refused = Runtime::new(adjacent.clone(), "move-seed").unwrap();
    run(
        &mut refused,
        "mover",
        vec![move_to("contact")],
        &config,
        &mut identity,
    );
    assert_eq!(refused.checkpoint(), &adjacent);
    set_counter(&mut adjacent, "mover", "gate", 100);
    let mut accepted = Runtime::new(adjacent, "move-seed").unwrap();
    run(
        &mut accepted,
        "mover",
        vec![move_to("contact")],
        &config,
        &mut identity,
    );
    let mover = owner(&accepted.checkpoint().state, "mover");
    assert_eq!(mover.location.position, Position { x: 3, y: 1 });
    assert_eq!(
        (mover.interaction_sequence, value(mover, "hits")),
        (Some(1), 200)
    );
    assert_eq!(
        value(owner(&accepted.checkpoint().state, "goal"), "touches"),
        0
    );
    assert_eq!(accepted.events().iter().filter(|event| matches!(event, GameEvent::ItemInteracted { via: Some(via), .. } if via == "move")).count(), 1);

    // The same pair can be contacted by direct siblings, bounded by this table alone.
    let mut outcomes = vec![move_to("contact"); 130];
    outcomes.push(json!({"type":"time","time":999}));
    run(&mut accepted, "mover", outcomes, &config, &mut identity);
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemInteracted { .. }))
            .count(),
        128
    );
    assert_eq!(f64::from(accepted.checkpoint().state.time), 999.0);
    assert_eq!(
        owner(&accepted.checkpoint().state, "mover").interaction_sequence,
        Some(129)
    );
    run(
        &mut accepted,
        "mover",
        vec![move_to("contact")],
        &config,
        &mut identity,
    );
    assert_eq!(
        owner(&accepted.checkpoint().state, "mover").interaction_sequence,
        Some(130)
    );

    // A rejected inner topology must not replace the warm parent's live population.
    let population_move = ResolvedMove {
        owner_item_id: "mover".into(),
        owner_item_uid: "mover".into(),
        target: Some(Selector::Item {
            item_uid: "contact".into(),
        }),
    };
    let mut rollback_random = SeededRandom::new("population-rollback");
    accepted
        .transact(&config, |pinned, draft, _| {
            apply_move(
                draft,
                &population_move,
                pinned,
                &config,
                &mut identity,
                &mut rollback_random,
                &mut 128,
            )?;
            let warm = draft.state.clone();
            let warm_facts = draft.facts.len();
            let owner_index = draft
                .state
                .items
                .iter()
                .position(|item| item.id == "mover")
                .expect("Accepted Move keeps its actor");
            attempt(
                draft,
                owner_index,
                &json!({ "type": "sequence", "outcome": [
                    drop_parcel(1), move_to("contact"), drop_parcel(4_294_967_296)
                ] }),
                None,
                "population-block",
                &config,
                &mut identity,
            )?;
            assert_eq!(draft.state, warm);
            assert_eq!(draft.facts.len(), warm_facts);
            apply_move(
                draft,
                &population_move,
                pinned,
                &config,
                &mut identity,
                &mut rollback_random,
                &mut 128,
            )?;
            Ok(())
        })
        .expect("Blocked inner topology must preserve the next live Move");
    assert_eq!(
        owner(&accepted.checkpoint().state, "mover").interaction_sequence,
        Some(132)
    );
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemInteracted { .. }))
            .count(),
        2
    );

    // Wander's smaller claim set must retain held orthogonals and the masked corner.
    let (mut source, mut initial) = fixture();
    source["spaces"][0]["width"] = json!(2);
    source["spaces"][0]["height"] = json!(2);
    source["spaces"][0]["mask"] = json!([{ "x": 0, "y": 1 }]);
    let config = GameConfig::from_value(source.clone()).expect("Wander geometry must decode");
    let mut actor = owner(&initial.state, "mover").clone();
    actor.location.position = Position { x: 0, y: 0 };
    let mut contact = owner(&initial.state, "goal").clone();
    contact.location.position = Position { x: 1, y: 1 };
    let mut distant = owner(&initial.state, "carrier").clone();
    let mut held = contact.clone();
    held.id = "held-blocker".into();
    held.location.position = Position { x: 1, y: 0 };
    held.item_hold_id = Some("held-neighbor".into());
    initial.state.items = vec![actor.clone(), contact.clone(), held].into();
    Rc::make_mut(&mut initial.state.jobs).clear();
    initial.state.previous_space = None;
    std::rc::Rc::make_mut(&mut initial.state.space_uid_by_instance)
        .retain(|space, _| space.as_str() == HOME || space.as_str() == REMOTE);
    let retained_json = serde_json::to_value(&initial.state).unwrap();
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let movement = ResolvedMove {
        owner_item_id: "mover".into(),
        owner_item_uid: "mover".into(),
        target: None,
    };
    let mut expected = SeededRandom::new("wander-claims");
    expected.next_f64();
    let mut random = SeededRandom::new("wander-claims");
    let mut allowance = 128;
    identity.begin_replay(Vec::new());
    let error = apply_move(
        &mut draft,
        &movement,
        &initial.state,
        &config,
        &mut identity,
        &mut random,
        &mut allowance,
    )
    .expect_err("Held orthogonal and masked side must prohibit Wander corner cutting");
    assert_eq!(
        serde_json::to_value(&error).unwrap()["domainData"],
        json!({"reason":"no-route"})
    );
    assert!(matches!(
        error.into_outcome_block().unwrap().reason,
        OutcomeBlockReason::MoveBlocked {
            reason: MoveFailure::NoRoute,
            ..
        }
    ));
    assert_eq!(allowance, 127);
    assert_eq!(random, expected);
    let receipt = identity.finish_replay();
    assert_eq!(
        (receipt.status, receipt.consumed),
        (IdentityReplayStatus::Matched, 0)
    );
    assert!(draft.facts.is_empty());
    assert_eq!(serde_json::to_value(&draft.state).unwrap(), retained_json);
    assert_eq!(serde_json::to_value(&initial.state).unwrap(), retained_json);

    // An endpoint aliases the first occurrence in its original Space, even when that
    // occurrence is distant. An earlier ID in another Space must not capture contact.
    source["spaces"][0]["width"] = json!(3);
    source["spaces"][0]["height"] = json!(1);
    source["spaces"][0]["mask"] = json!([]);
    let config = GameConfig::from_value(source).unwrap();
    contact.id = "aliased-contact".into();
    contact.location.position = Position { x: 1, y: 0 };
    distant.id = contact.id.clone();
    distant.location.position = Position { x: 2, y: 0 };
    distant.inventories = None;
    let mut foreign = distant.clone();
    foreign.location.space = REMOTE.into();
    foreign.location.position = Position { x: 0, y: 0 };
    for same_space_alias in [true, false] {
        let mut pinned = initial.state.clone();
        pinned.items = vec![actor.clone(), foreign.clone()].into();
        if same_space_alias {
            Rc::make_mut(&mut pinned.items).push(distant.clone());
        }
        Rc::make_mut(&mut pinned.items).push(contact.clone());
        let before = serde_json::to_value(&pinned).unwrap();
        let mut draft = RuntimeDraft::new(pinned.clone());
        let mut random = SeededRandom::new("wander-alias");
        let mut expected = random.clone();
        expected.next_f64();
        let mut allowance = 128;
        identity.begin_replay(Vec::new());
        let error = apply_move(
            &mut draft,
            &movement,
            &pinned,
            &config,
            &mut identity,
            &mut random,
            &mut allowance,
        )
        .expect_err("The selected original occurrence must refuse without trying another alias");
        let reason = error.into_outcome_block().unwrap().reason;
        if same_space_alias {
            assert!(matches!(
                reason,
                OutcomeBlockReason::MoveBlocked {
                    reason: MoveFailure::NoInteraction,
                    ..
                }
            ));
        } else {
            assert!(
                matches!(reason, OutcomeBlockReason::InteractionUnavailable {
                interaction_uid, reason: InteractionFailure::AvailabilityUnmet { .. }, ..
            } if interaction_uid == "first")
            );
        }
        assert_eq!(random, expected);
        assert_eq!(allowance, 127);
        let receipt = identity.finish_replay();
        assert_eq!(
            (receipt.status, receipt.consumed),
            (IdentityReplayStatus::Matched, 0)
        );
        assert!(draft.facts.is_empty());
        assert_eq!(serde_json::to_value(&draft.state).unwrap(), before);
        assert_eq!(serde_json::to_value(&pinned).unwrap(), before);
    }

    // The first ID occurrence owns admission. A stale face is a no-op even when held;
    // a later occurrence matching the captured UID must not spend allowance or entropy.
    let mut stale = foreign;
    stale.id = actor.id.clone();
    stale.item_hold_id = Some("stale-owner-hold".into());
    let mut pinned = initial.state;
    pinned.items = vec![stale, actor, contact].into();
    let before = serde_json::to_value(&pinned).unwrap();
    let mut draft = RuntimeDraft::new(pinned.clone());
    let mut random = SeededRandom::new("stale-owner");
    let untouched = random.clone();
    let mut allowance = 128;
    identity.begin_replay(Vec::new());
    assert_eq!(
        apply_move(
            &mut draft,
            &movement,
            &pinned,
            &config,
            &mut identity,
            &mut random,
            &mut allowance,
        )
        .unwrap(),
        OutcomeStatus::Accepted
    );
    assert_eq!(random, untouched);
    assert_eq!(allowance, 128);
    let receipt = identity.finish_replay();
    assert_eq!(
        (receipt.status, receipt.consumed),
        (IdentityReplayStatus::Matched, 0)
    );
    assert!(draft.facts.is_empty());
    assert_eq!(serde_json::to_value(&draft.state).unwrap(), before);
    assert_eq!(serde_json::to_value(&pinned).unwrap(), before);
}

// Portable placement preserves ownership/work and rejects a complete initialized output tail.
#[test]
fn placement_keeps_identity_and_active_geometry_without_contacts_or_partial_quantity() {
    let (source, initial) = fixture();
    let config = GameConfig::from_value(source.clone()).unwrap();
    let mut identity = RuntimeIdentity::new("placement");
    let original = owner(&initial.state, "carrier").clone();
    let jobs = initial.state.jobs.clone();
    let mut runtime = Runtime::new(initial.clone(), "placement-seed").unwrap();
    let self_remote = json!({ "type": "item", "subject": "self", "placement": "drop", "destination": { "type": "space", "spaceUid": "remote" } });
    run(
        &mut runtime,
        "carrier",
        vec![self_remote],
        &config,
        &mut identity,
    );
    let moved = owner(&runtime.checkpoint().state, "carrier");
    let mut expected = original;
    expected.location.space = REMOTE.into();
    expected.location.position = Position { x: 2, y: 0 };
    assert_ne!(moved.revision, expected.revision);
    expected.revision.clone_from(&moved.revision);
    assert_eq!(moved, &expected);
    assert_eq!(runtime.checkpoint().state.jobs, jobs);
    assert_eq!(runtime.checkpoint().state.current_space, HOME);

    // Both relocation entry points replace every exact-ID occurrence with the first
    // owner's complete moved payload, while issuing one revision and one receipt.
    for exact in [false, true] {
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut alias = owner(&initial.state, "goal").clone();
        alias.id = "carrier".into();
        alias.item_hold_id = Some("ignored-later-alias".into());
        Rc::make_mut(&mut draft.state.items).push(alias);
        let pinned = draft.state.clone();
        let before = serde_json::to_value(&pinned).unwrap();
        let location = BoardLocation {
            space: REMOTE.into(),
            position: Position { x: 2, y: 0 },
        };
        identity.begin_replay(vec!["alias-relocation".into()]);
        if exact {
            relocate_exact(&mut draft, "carrier", &location, &config, &mut identity).unwrap();
        } else {
            let mut random = SeededRandom::new("alias-relocation");
            apply_self(
                &mut draft,
                &ResolvedSelfDrop {
                    owner_item_id: "carrier".into(),
                    placement: Placement::Drop,
                    destination: Some(DropDestination::Space {
                        space_uid: "remote".into(),
                    }),
                },
                &owner(&pinned, "carrier").location,
                &config,
                &mut identity,
                &mut random,
            )
            .unwrap();
        }
        let mut expected = owner(&pinned, "carrier").clone();
        expected.location = location;
        expected.revision = "revision:alias-relocation".into();
        let aliases: Vec<_> = draft
            .state
            .items
            .iter()
            .filter(|item| item.id == "carrier")
            .collect();
        assert_eq!(aliases, [&expected, &expected]);
        assert_eq!(draft.facts.len(), 1);
        assert_eq!(identity.finish_replay().consumed, 1);
        assert_eq!(serde_json::to_value(&pinned).unwrap(), before);
    }
    let before = runtime.checkpoint().clone();
    run(
        &mut runtime,
        "carrier",
        vec![
            json!({ "type": "item", "subject": "self", "placement": "drop", "destination": "previous" }),
        ],
        &config,
        &mut identity,
    );
    assert_eq!(runtime.checkpoint(), &before);
    run(
        &mut runtime,
        "carrier",
        vec![
            json!({ "type": "item", "subject": "item", "itemUid": "parcel", "quantity": { "min": 1, "max": 1 }, "placement": "drop", "destination": { "type": "inventory", "owner": "self", "spaceUid": "room" } }),
        ],
        &config,
        &mut identity,
    );
    let parcel = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == "parcel")
        .unwrap();
    assert_eq!(parcel.location.space, ROOM);
    assert_eq!(parcel.location.position, Position { x: 2, y: 0 });

    // Parent follows this exact Inventory owner after relocation, independently of navigation.
    let parcel_id = parcel.id.clone();
    let parcel_counters = parcel.counters.clone();
    run(
        &mut runtime,
        &parcel_id,
        vec![
            json!({ "type": "item", "subject": "self", "placement": "drop", "destination": { "type": "parent" } }),
        ],
        &config,
        &mut identity,
    );
    let returned = owner(&runtime.checkpoint().state, &parcel_id);
    assert_eq!(returned.location.space, REMOTE);
    assert_eq!(returned.location.position, Position { x: 1, y: 0 });
    assert_eq!(returned.counters, parcel_counters);
    assert_eq!(runtime.checkpoint().state.current_space, HOME);
    assert_eq!(
        runtime.checkpoint().state.previous_space,
        before.state.previous_space
    );

    let positioned = json!({ "type": "item", "subject": "item", "itemUid": "parcel", "quantity": { "min": 2, "max": 2 }, "placement": "drop", "target": { "type": "position", "spaceUid": "fresh", "x": 1, "y": 0 } });
    run(
        &mut runtime,
        "mover",
        vec![positioned.clone()],
        &config,
        &mut identity,
    );
    let parcels: Vec<_> = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .filter(|item| item.item_uid == "parcel" && item.location.space == FRESH)
        .collect();
    assert_eq!(parcels.len(), 2);
    assert_eq!(
        (value(parcels[0], "uses"), value(parcels[1], "uses")),
        (0, 0)
    );
    assert_eq!(parcels[0].interaction_sequence, None);
    assert_eq!(parcels[1].interaction_sequence, None);
    assert!(matches!(runtime.events()[0], GameEvent::ItemSpawned { .. }));
    assert!(matches!(runtime.events()[1], GameEvent::ItemSpawned { .. }));
    assert!(
        runtime
            .events()
            .iter()
            .all(|event| !matches!(event, GameEvent::ItemInteracted { .. }))
    );
    let contact = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == "contact" && item.location.space == FRESH)
        .unwrap();
    assert_eq!(value(contact, "touches"), 0);
    assert_eq!(contact.interaction_sequence, None);

    let (_, initial) = fixture();
    let mut random_runtime = Runtime::new(initial.clone(), "placement-seed").unwrap();
    let mut random = SeededRandom::new("occupied:0");
    let mut random_identity = RuntimeIdentity::new("random");
    random_runtime
        .transact(&config, |pinned, draft, _| {
            let drop = ResolvedItemDrop {
                item_uid: "parcel".into(),
                quantity: 1,
                placement: Placement::Random,
                destination: Some(serakki_engine::prepared_outcome::DropDestination::Space {
                    space_uid: "fresh".into(),
                }),
                target: None,
            };
            apply_item(
                draft,
                ItemDropApply {
                    outcome: &drop,
                    origin: &owner(pinned, "mover").location,
                    origin_item_id: "mover",
                },
                &config,
                &mut random_identity,
                &mut random,
            )
        })
        .unwrap();
    // This seed chooses the occupied center, then the row-first nearest free cell, not a uniform free cell.
    let parcel = random_runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == "parcel")
        .unwrap();
    assert_eq!(parcel.location.position, Position { x: 0, y: 0 });
    assert_eq!(value(parcel, "uses"), 0);

    // Safe authored coordinates can have an unsafe Manhattan sum. JS rounds the
    // one-unit difference away, so the row/column tie picks x=0 rather than x=1.
    let mut wide_source = source.clone();
    let board = wide_source["spaces"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|space| space["uid"] == "fresh")
        .unwrap();
    board["width"] = json!(2);
    board["board"] = json!([]);
    let wide_config = GameConfig::from_value(wide_source).unwrap();
    let mut wide = Runtime::new(initial.clone(), "wide-anchor").unwrap();
    let mut wide_identity = RuntimeIdentity::new("unused");
    wide_identity.begin_replay(vec!["wide-item".into(), "wide-revision".into()]);
    run(
        &mut wide,
        "mover",
        vec![json!({
            "type":"item","subject":"item","itemUid":"parcel","placement":"drop",
            "quantity":{"min":1,"max":1},
            "target":{"type":"position","spaceUid":"fresh","x":9_000_000_000_000_000_u64,"y":9_000_000_000_000_000_u64}
        })],
        &wide_config,
        &mut wide_identity,
    );
    let parcel = wide
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == "parcel" && item.location.space == FRESH)
        .unwrap();
    assert_eq!(parcel.location.position, Position { x: 0, y: 0 });
    assert_eq!(wide_identity.finish_replay().consumed, 2);

    // The public Cheat command uses the same ordinary placement rank. Its origin
    // is an admitted safe integer even when the Manhattan sum loses a unit in JS.
    let mut cheat_initial = initial.clone();
    Rc::make_mut(&mut cheat_initial.state.space_uid_by_instance)
        .insert(FRESH.into(), "fresh".into());
    let mut cheat = Runtime::new(cheat_initial, "wide-cheat-anchor").unwrap();
    wide_identity.begin_replay(vec!["cheat-item".into(), "cheat-revision".into()]);
    let spawned = cheat
        .transact(&wide_config, |_, draft, _| {
            serakki_engine::cheat_spawn::spawn(
                draft,
                "parcel",
                Some(&BoardLocation {
                    space: FRESH.into(),
                    position: Position {
                        x: 9_000_000_000_000_000,
                        y: 9_000_000_000_000_000,
                    },
                }),
                true,
                &wide_config,
                &mut wide_identity,
            )
        })
        .unwrap();
    assert_eq!(spawned.location.position, Position { x: 0, y: 0 });
    assert_eq!(wide_identity.finish_replay().consumed, 2);

    let mut capacity = Runtime::new(initial.clone(), "placement-seed").unwrap();
    let mut random = SeededRandom::new("capacity");
    let untouched = random.clone();
    let mut capacity_identity = RuntimeIdentity::new("capacity");
    let error = capacity
        .transact(&config, |pinned, draft, _| {
            let drop = ResolvedItemDrop {
                item_uid: "parcel".into(),
                quantity: 4_294_967_296,
                placement: Placement::Random,
                destination: None,
                target: None,
            };
            apply_item(
                draft,
                ItemDropApply {
                    outcome: &drop,
                    origin: &owner(pinned, "mover").location,
                    origin_item_id: "mover",
                },
                &config,
                &mut capacity_identity,
                &mut random,
            )
        })
        .expect_err("The complete oversized quantity must refuse");
    assert_eq!(
        serde_json::to_value(&error).unwrap()["domainData"],
        json!({"reason":"board:full"})
    );
    assert_eq!(capacity.checkpoint(), &initial);
    assert_eq!(random, untouched);
    assert_eq!(capacity_identity.issue().unwrap(), "capacity:1");

    // The internal placement cause remains native data; the TS domain error exposes
    // only its own reason, including when an owned Inventory caused rejection.
    let mut self_inventory = RuntimeDraft::new(initial.state.clone());
    identity.begin_replay(Vec::new());
    let error = apply_self(
        &mut self_inventory,
        &ResolvedSelfDrop {
            owner_item_id: "carrier".into(),
            placement: Placement::Drop,
            destination: Some(DropDestination::Previous {
                space: Some(ROOM.into()),
            }),
        },
        &owner(&initial.state, "carrier").location,
        &config,
        &mut identity,
        &mut SeededRandom::new("self-inventory"),
    )
    .expect_err("Self must not enter its own Inventory");
    assert_eq!(
        serde_json::to_value(&error).unwrap()["domainData"],
        json!({"reason":"self-inventory"})
    );
    assert_eq!(self_inventory.state, initial.state);
    assert!(self_inventory.facts.is_empty());
    assert_eq!(identity.finish_replay().consumed, 0);

    let mut gated_source = source;
    gated_source["items"]["parcel"]["counters"][0]["initial"] = json!(0);
    let gated_config = GameConfig::from_value(gated_source).unwrap();
    let mut gated = Runtime::new(initial.clone(), "placement-seed").unwrap();
    let mut gated_identity = RuntimeIdentity::new("gated");
    run(
        &mut gated,
        "mover",
        vec![positioned.clone()],
        &gated_config,
        &mut gated_identity,
    );
    assert_eq!(
        gated
            .checkpoint()
            .state
            .items
            .iter()
            .filter(|item| item.item_uid == "parcel" && item.location.space == FRESH)
            .count(),
        2
    );
    assert!(
        gated
            .events()
            .iter()
            .all(|event| !matches!(event, GameEvent::ItemInteracted { .. }))
    );

    let mut rejected = Runtime::new(initial.clone(), "placement-seed").unwrap();
    let mut rejected_identity = RuntimeIdentity::new("rejected");
    run(
        &mut rejected,
        "mover",
        vec![positioned, drop_parcel(4_294_967_296)],
        &config,
        &mut rejected_identity,
    );
    assert_eq!(rejected.checkpoint(), &initial);
    assert!(rejected.events().is_empty());
    assert_eq!(rejected_identity.issue().unwrap(), "rejected:7");

    // Self Drop resolves a destination before the relocation's held admission.
    // Initialization identities survive rejection even though its world candidate does not.
    let mut held_world = Runtime::new(initial.clone(), "held-self-drop").unwrap();
    let mover = owner(&initial.state, "mover");
    identity.begin_replay(vec!["held-control".into()]);
    let acquired = held_world
        .transact(&config, |_, draft, _| {
            serakki_engine::hold_item::hold(
                draft,
                &serakki_engine::item_reference::BoardItemReference {
                    item_id: mover.id.clone(),
                    item_uid: mover.item_uid.clone(),
                    location: mover.location.clone(),
                },
                &mut identity,
            )
        })
        .unwrap();
    assert!(matches!(
        acquired,
        serakki_engine::hold_item::HoldResult::Held(_)
    ));
    assert_eq!(identity.finish_replay().consumed, 1);
    let held_initial = held_world.checkpoint().clone();
    let mut observed = Vec::new();
    for destination in [
        DropDestination::Previous { space: None },
        DropDestination::Space {
            space_uid: "fresh".into(),
        },
    ] {
        let mut held = Runtime::new(held_initial.clone(), "held-self-drop").unwrap();
        identity.begin_replay(vec!["held-init".into(), "held-init-revision".into()]);
        let error = held
            .transact(&config, |pinned, draft, random| {
                apply_self(
                    draft,
                    &ResolvedSelfDrop {
                        owner_item_id: "mover".into(),
                        placement: Placement::Drop,
                        destination: Some(destination.clone()),
                    },
                    &owner(pinned, "mover").location,
                    &config,
                    &mut identity,
                    random,
                )
            })
            .unwrap_err();
        let wire = serde_json::to_value(error).unwrap();
        observed.push((
            wire["domainTag"].clone(),
            wire["domainData"].clone(),
            identity.finish_replay().consumed,
        ));
        assert_eq!(held.checkpoint(), &held_initial);
        assert!(held.events().is_empty());
    }
    assert_eq!(
        observed,
        [
            (
                json!("DropDestinationUnavailableError"),
                json!({"reason":"missing-previous"}),
                0
            ),
            (json!("ItemHeldError"), json!({"itemId":"mover"}), 2),
        ]
    );

    // Lazy Self Inventory creation revises the owner before relocation. The fresh
    // object must still be recognized as Self, while its abandoned identities stay spent.
    let mut lazy = Runtime::new(initial.clone(), "lazy-self-drop").unwrap();
    identity.begin_replay(vec![
        "lazy-child".into(),
        "lazy-child-revision".into(),
        "lazy-owner-revision".into(),
    ]);
    let error = lazy
        .transact(&config, |pinned, draft, random| {
            apply_self(
                draft,
                &ResolvedSelfDrop {
                    owner_item_id: "carrier".into(),
                    placement: Placement::Drop,
                    destination: Some(DropDestination::Inventory {
                        owner_item_id: "carrier".into(),
                        owner_is_self: true,
                        space_uid: "fresh".into(),
                    }),
                },
                &owner(pinned, "carrier").location,
                &config,
                &mut identity,
                random,
            )
        })
        .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"self-inventory"})
    );
    assert_eq!(identity.finish_replay().consumed, 3);
    assert_eq!(lazy.checkpoint(), &initial);
    assert!(lazy.events().is_empty());

    // Internal relocation accepts an unpublished alias candidate. A different Item
    // object sharing this ID can own the destination without being the moving Self.
    for exact in [true, false] {
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut first = owner(&initial.state, "carrier").clone();
        let own_fresh = r#"["inventory","carrier","fresh"]"#;
        first.inventories = Some([("fresh".into(), own_fresh.into())].into_iter().collect());
        Rc::make_mut(&mut draft.state.space_uid_by_instance)
            .insert(own_fresh.into(), "fresh".into());
        Rc::make_mut(&mut draft.state.items).insert(0, first.clone());
        let pinned = draft.state.clone();
        let location = BoardLocation {
            space: ROOM.into(),
            position: Position { x: 2, y: 0 },
        };
        identity.begin_replay(vec!["occurrence-relocation".into()]);
        if exact {
            relocate_exact(&mut draft, "carrier", &location, &config, &mut identity).unwrap();
        } else {
            apply_self(
                &mut draft,
                &ResolvedSelfDrop {
                    owner_item_id: "carrier".into(),
                    placement: Placement::Drop,
                    destination: Some(DropDestination::Previous {
                        space: Some(ROOM.into()),
                    }),
                },
                &first.location,
                &config,
                &mut identity,
                &mut SeededRandom::new("occurrence-relocation"),
            )
            .unwrap();
        }
        let aliases: Vec<_> = draft
            .state
            .items
            .iter()
            .filter(|item| item.id == "carrier")
            .collect();
        assert_eq!(aliases.len(), 2);
        assert_eq!(aliases[0], aliases[1]);
        assert_eq!(aliases[0].location.space, ROOM);
        assert_eq!(aliases[0].revision, "revision:occurrence-relocation");
        assert_eq!(aliases[0].inventories, first.inventories);
        assert_eq!(draft.facts.len(), 1);
        assert_eq!(identity.finish_replay().consumed, 1);
        assert_eq!(pinned.items[0], first);
    }

    // Two distinct intermediate owners can share an ID too. Stopping at their
    // repeated ID would hide this path back to the moving object's own Inventory.
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let room_a = r#"["inventory","cycle-owner","fresh"]"#;
    let room_b = r#"["inventory","cycle-owner","room"]"#;
    for (uid, room, containing, x) in [("fresh", room_a, room_b, 0), ("room", room_b, ROOM, 2)] {
        let mut item = owner(&initial.state, "mover").clone();
        item.id = "cycle-owner".into();
        item.inventories = Some([(uid.into(), room.into())].into_iter().collect());
        item.location = BoardLocation {
            space: containing.into(),
            position: Position { x, y: 0 },
        };
        Rc::make_mut(&mut draft.state.items).push(item);
        Rc::make_mut(&mut draft.state.space_uid_by_instance).insert(room.into(), uid.into());
    }
    let pinned = draft.state.clone();
    identity.begin_replay(vec!["cycle-must-not-revise".into()]);
    let error = relocate_exact(
        &mut draft,
        "carrier",
        &BoardLocation {
            space: room_a.into(),
            position: Position { x: 0, y: 0 },
        },
        &config,
        &mut identity,
    )
    .expect_err("Exact occurrence traversal must find the actual Self cycle");
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"inventory:self"})
    );
    assert_eq!(identity.finish_replay().consumed, 0);
    assert_eq!(draft.state, pinned);
    assert!(draft.facts.is_empty());
}
