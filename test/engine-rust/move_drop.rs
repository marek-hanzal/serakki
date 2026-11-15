use serakki_engine::board_geometry::BoardGeometry;
use serakki_engine::counter::CounterNumber;
use serakki_engine::drop_outcome::{ItemDropApply, apply_item, apply_self, relocate_exact};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::GameEvent;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_random::WorldRandom;
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::interaction_failure::InteractionFailure;
use serakki_engine::item_location::{BoardLocation, Position};
use serakki_engine::item_query::Selector;
use serakki_engine::move_failure::MoveFailure;
use serakki_engine::move_outcome::apply as apply_move;
use serakki_engine::move_path::{MoveGoal, MovePlan, MoveTarget, read_move_path};
use serakki_engine::outcome_attempt::attempt;
use serakki_engine::outcome_program::OutputTable;
use serakki_engine::outcome_result::{OutcomeBlockReason, OutcomeStatus};
use serakki_engine::prepared_outcome::{
    DropDestination, Placement, ResolvedItemDrop, ResolvedMove, ResolvedSelfDrop,
};
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};
use std::rc::Rc;
#[path = "fixture.rs"]
mod fixture;
const HOME: u64 = 1;
const REMOTE: u64 = 2;
const ROOM: u64 = 3;
fn fixture() -> (Value, Checkpoint) {
    let source: Value = serde_json::from_str(include_str!("move-drop.json"))
        .expect("Synthetic Move and Drop fixture checkpoint decodes");
    (
        source["config"].clone(),
        serde_json::from_value(source["checkpoint"].clone())
            .expect("Synthetic Move and Drop fixture checkpoint decodes"),
    )
}
fn config(source: Value) -> GameConfig {
    GameConfig::from_value(fixture::core(source)).expect("Move and Drop Config admits definitions")
}
fn owner(state: &CheckpointState, id: u64) -> &RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Expected Move or Drop participant remains live")
}
fn set_counter(checkpoint: &mut Checkpoint, id: u64, uid: u32, value: i64) {
    Rc::make_mut(&mut checkpoint.state.items)
        .iter_mut()
        .find(|item| item.id == id)
        .expect("Move and Drop fixture owns a bounded Counter receipt")
        .counters
        .as_mut()
        .expect("Move and Drop fixture owns a bounded Counter receipt")
        .get_mut(&uid)
        .expect("Move and Drop fixture owns a bounded Counter receipt")
        .value = CounterNumber::from_hundredths(value)
        .expect("Move and Drop fixture owns a bounded Counter receipt");
}
fn value(item: &RuntimeItem, uid: u32) -> i64 {
    item.counters
        .as_ref()
        .expect("Move or Drop participant owns the requested Counter")[&uid]
        .value
        .hundredths()
}
fn plan(value: Value) -> OutputTable {
    serde_json::from_value(value).expect("Current typed output plan decodes")
}
fn run(runtime: &mut Runtime, owner_id: u64, outcomes: Vec<Value>, config: &GameConfig) {
    runtime
        .transact(config, |_, draft, random, identity| {
            let index = draft
                .state
                .items
                .iter()
                .position(|item| item.id == owner_id)
                .expect("Synthetic Move and Drop attempt settles");
            attempt(
                draft,
                index,
                &plan(json!({"type":"sequence","outcome":outcomes})),
                None,
                config,
                identity,
                random,
            )
        })
        .expect("Synthetic Move and Drop attempt settles");
}
fn move_to(item_uid: u32) -> Value {
    json!({"type":"move","target":{"type":"item","itemUid":item_uid}})
}
fn drop_parcel(quantity: u64) -> Value {
    json!({"type":"item","subject":"item","itemUid":23,"placement":"random","quantity":{"min":quantity,"max":quantity}})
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
            item_id: 101,
            position: position(6, 6),
        },
        MoveTarget {
            item_id: 102,
            position: position(2, 4),
        },
        MoveTarget {
            item_id: 103,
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
    assert_eq!((target_item_id, distance), (103, 8));
    assert_eq!(step.position, position(0, 3));
    assert_eq!(step.contact_item_id, None);
    let geometry = BoardGeometry {
        width: 2,
        height: 2,
        mask: vec![position(0, 1)],
    };
    let targets = [MoveTarget {
        item_id: 104,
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
            .map(|step| (step.position.clone(), step.contact_item_id))
            .collect::<Vec<_>>(),
        [
            (position(1, 0), None),
            (position(0, 1), None),
            (position(1, 1), Some(104)),
        ]
    );
}

// Live requery, contact ownership, bounded sibling Moves and atomic tails share one outer write.
#[test]
fn move_requeries_then_rolls_back_blocked_tails_and_settles_selected_contact() {
    let (source, initial) = fixture();
    let cfg = config(source);
    let mut runtime = Runtime::new(initial).unwrap();
    run(&mut runtime, 13, vec![move_to(19)], &cfg);
    assert_eq!(
        owner(&runtime.checkpoint().state, 13).location.position,
        Position { x: 1, y: 0 }
    );
    run(&mut runtime, 13, vec![move_to(21)], &cfg);
    assert_eq!(
        owner(&runtime.checkpoint().state, 13).location.position,
        Position { x: 2, y: 1 }
    );
    assert_eq!(
        owner(&runtime.checkpoint().state, 15).location.space,
        REMOTE
    );
    let before = runtime.checkpoint().clone();
    run(
        &mut runtime,
        13,
        vec![move_to(19), drop_parcel(4_294_967_296)],
        &cfg,
    );
    assert_eq!(runtime.checkpoint().state, before.state);
    assert_eq!(runtime.checkpoint().random, before.random);
    assert_eq!(runtime.checkpoint().sequence, before.sequence);
    assert_eq!(
        runtime.checkpoint().identity_cursor,
        before.identity_cursor + 1
    );
    assert!(runtime.events().is_empty());
    let mut held = before.clone();
    held.identity_cursor += 1;
    let hold_id = held.identity_cursor;
    Rc::make_mut(&mut held.state.items)
        .iter_mut()
        .find(|item| item.id == 13)
        .unwrap()
        .item_hold_id = Some(hold_id);
    let held_before = held.clone();
    let mut held = Runtime::new(held).unwrap();
    let movement = ResolvedMove {
        owner_item_id: 13,
        owner_item_uid: 14,
        target: Some(Selector::Any),
    };
    assert!(
        held.transact(&cfg, |pinned, draft, random, identity| apply_move(
            draft, &movement, pinned, &cfg, identity, random, &mut 128
        ))
        .is_err()
    );
    assert_eq!(held.checkpoint(), &held_before);
    let mut adjacent = before;
    Rc::make_mut(&mut adjacent.state.items)
        .iter_mut()
        .find(|item| item.id == 13)
        .unwrap()
        .location
        .position = Position { x: 3, y: 1 };
    let mut refused = Runtime::new(adjacent.clone()).unwrap();
    run(&mut refused, 13, vec![move_to(19)], &cfg);
    assert_eq!(refused.checkpoint(), &adjacent);
    set_counter(&mut adjacent, 13, 1, 100);
    let mut accepted = Runtime::new(adjacent).unwrap();
    run(&mut accepted, 13, vec![move_to(19)], &cfg);
    let mover = owner(&accepted.checkpoint().state, 13);
    assert_eq!(mover.location.position, Position { x: 3, y: 1 });
    assert_eq!(value(mover, 2), 200);
    assert_eq!(value(owner(&accepted.checkpoint().state, 9), 3), 0);
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(
                |event| matches!(event,GameEvent::ItemInteracted{via:Some(via),..}if via=="move")
            )
            .count(),
        1
    );
    let mut outcomes = vec![move_to(19); 130];
    outcomes.push(json!({"type":"time","time":999}));
    run(&mut accepted, 13, outcomes, &cfg);
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemInteracted { .. }))
            .count(),
        128
    );
    assert_eq!(f64::from(accepted.checkpoint().state.time), 999.0);
    run(&mut accepted, 13, vec![move_to(19)], &cfg);
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemInteracted { .. }))
            .count(),
        1
    );
    let movement = ResolvedMove {
        owner_item_id: 13,
        owner_item_uid: 14,
        target: Some(Selector::Item { item_uid: 19 }),
    };
    accepted.transact(&cfg,|pinned,draft,random,identity|{
        apply_move(draft,&movement,pinned,&cfg,identity,random,&mut 128)?;let warm=draft.state.clone();let facts=draft.facts.len();let index=draft.state.items.iter().position(|item|item.id==13).unwrap();
        attempt(draft,index,&plan(json!({"type":"sequence","outcome":[drop_parcel(1),move_to(19),drop_parcel(4_294_967_296)]})),None,&cfg,identity,random)?;
        assert_eq!(draft.state,warm);assert_eq!(draft.facts.len(),facts);apply_move(draft,&movement,pinned,&cfg,identity,random,&mut 128)?;Ok(())
    }).unwrap();
    assert_eq!(
        accepted
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemInteracted { .. }))
            .count(),
        2
    );

    // Wander retains held orthogonal claims and cannot cut a masked diagonal.
    let (mut source, mut initial) = fixture();
    source["spaces"][0]["width"] = json!(2);
    source["spaces"][0]["height"] = json!(2);
    source["spaces"][0]["mask"] = json!([{"x":0,"y":1}]);
    let cfg = config(source.clone());
    let mut actor = owner(&initial.state, 13).clone();
    actor.location.position = Position { x: 0, y: 0 };
    let mut contact = owner(&initial.state, 9).clone();
    contact.location.position = Position { x: 1, y: 1 };
    let mut distant = owner(&initial.state, 5).clone();
    let mut held = contact.clone();
    held.id = 18;
    held.revision = 19;
    held.item_hold_id = Some(20);
    held.location.position = Position { x: 1, y: 0 };
    initial.state.items = vec![actor.clone(), contact.clone(), held].into();
    Rc::make_mut(&mut initial.state.jobs).clear();
    initial.state.previous_space = None;
    Rc::make_mut(&mut initial.state.spaces).retain(|row| row.id == HOME || row.id == REMOTE);
    initial.identity_cursor = 20;
    let pinned = initial.state.clone();
    let mut draft = RuntimeDraft::new(pinned.clone());
    let movement = ResolvedMove {
        owner_item_id: 13,
        owner_item_uid: 14,
        target: None,
    };
    let mut cursor = 20;
    let mut random = WorldRandom::new(initial.random).unwrap();
    let untouched = random.state();
    let mut allowance = 128;
    let error = apply_move(
        &mut draft,
        &movement,
        &pinned,
        &cfg,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut random,
        &mut allowance,
    )
    .unwrap_err();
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
    assert_eq!(random.state(), untouched);
    assert!(!random.drawn());
    assert_eq!(cursor, 20);
    assert!(draft.facts.is_empty());
    assert_eq!(draft.state, pinned);
    // These duplicate layouts are direct unpublished API inputs, never valid checkpoints.
    source["spaces"][0]["width"] = json!(3);
    source["spaces"][0]["height"] = json!(1);
    source["spaces"][0]["mask"] = json!([]);
    let cfg = config(source);
    contact.id = 100;
    contact.location.position = Position { x: 1, y: 0 };
    distant.id = 100;
    distant.location.position = Position { x: 2, y: 0 };
    let mut foreign = distant.clone();
    foreign.location.space = REMOTE;
    foreign.location.position = Position { x: 0, y: 0 };
    for alias in [true, false] {
        let mut pinned = initial.state.clone();
        pinned.items = vec![actor.clone(), foreign.clone()].into();
        if alias {
            Rc::make_mut(&mut pinned.items).push(distant.clone())
        }
        Rc::make_mut(&mut pinned.items).push(contact.clone());
        let mut draft = RuntimeDraft::new(pinned.clone());
        let mut random = WorldRandom::new(initial.random).unwrap();
        let untouched = random.state();
        let mut allowance = 128;
        let error = apply_move(
            &mut draft,
            &movement,
            &pinned,
            &cfg,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random,
            &mut allowance,
        )
        .unwrap_err();
        let reason = error.into_outcome_block().unwrap().reason;
        if alias {
            assert!(matches!(
                reason,
                OutcomeBlockReason::MoveBlocked {
                    reason: MoveFailure::NoInteraction,
                    ..
                }
            ))
        } else {
            assert!(matches!(
                reason,
                OutcomeBlockReason::InteractionUnavailable {
                    interaction_uid: 16,
                    reason: InteractionFailure::AvailabilityUnmet { .. },
                    ..
                }
            ))
        }
        assert_eq!(random.state(), untouched);
        assert!(!random.drawn());
        assert_eq!(allowance, 127);
        assert!(draft.facts.is_empty());
        assert_eq!(draft.state, pinned);
    }
    let mut stale = foreign;
    stale.id = actor.id;
    stale.item_hold_id = Some(999);
    let mut pinned = initial.state;
    pinned.items = vec![stale, actor, contact].into();
    let mut draft = RuntimeDraft::new(pinned.clone());
    let mut random = WorldRandom::new([1, 2, 3, 4]).unwrap();
    let untouched = random.state();
    let mut allowance = 128;
    assert_eq!(
        apply_move(
            &mut draft,
            &movement,
            &pinned,
            &cfg,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random,
            &mut allowance
        )
        .unwrap(),
        OutcomeStatus::Accepted
    );
    assert_eq!(random.state(), untouched);
    assert!(!random.drawn());
    assert_eq!(allowance, 128);
    assert!(draft.facts.is_empty());
    assert_eq!(draft.state, pinned);
}

// Placement preserves live ownership/work and refuses a complete initialized output tail.
#[test]
fn placement_keeps_identity_and_active_geometry_without_contacts_or_partial_quantity() {
    let (source, initial) = fixture();
    let cfg = config(source.clone());
    let original = owner(&initial.state, 5).clone();
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    run(
        &mut runtime,
        5,
        vec![
            json!({"type":"item","subject":"self","placement":"drop","destination":{"type":"space","spaceUid":10}}),
        ],
        &cfg,
    );
    let moved = owner(&runtime.checkpoint().state, 5);
    let mut expected = original;
    expected.location.space = REMOTE;
    expected.location.position = Position { x: 2, y: 0 };
    assert_ne!(moved.revision, expected.revision);
    expected.revision = moved.revision;
    assert_eq!(moved, &expected);
    assert_eq!(runtime.checkpoint().state.jobs, initial.state.jobs);
    assert_eq!(runtime.checkpoint().state.current_space, HOME);
    assert_eq!(runtime.checkpoint().state.spaces, initial.state.spaces);
    for exact in [false, true] {
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut alias = owner(&initial.state, 9).clone();
        alias.id = 5;
        alias.item_hold_id = Some(999);
        Rc::make_mut(&mut draft.state.items).push(alias);
        let pinned = draft.state.clone();
        let location = BoardLocation {
            space: REMOTE,
            position: Position { x: 2, y: 0 },
        };
        let mut cursor = 17;
        let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
        if exact {
            relocate_exact(&mut draft, &5, &location, &cfg, &mut identity).unwrap();
        } else {
            apply_self(
                &mut draft,
                &ResolvedSelfDrop {
                    owner_item_id: 5,
                    placement: Placement::Drop,
                    destination: Some(DropDestination::Space { space_uid: 10 }),
                },
                &owner(&pinned, 5).location,
                &cfg,
                &mut identity,
                &mut WorldRandom::new(initial.random).unwrap(),
            )
            .unwrap();
        }
        let mut expected = owner(&pinned, 5).clone();
        expected.location = location;
        expected.revision = 18;
        let aliases: Vec<_> = draft
            .state
            .items
            .iter()
            .filter(|item| item.id == 5)
            .collect();
        assert_eq!(aliases, [&expected, &expected]);
        assert_eq!(draft.facts.len(), 1);
        assert_eq!(cursor, 18);
        assert_eq!(owner(&pinned, 5), owner(&initial.state, 5));
    }
    let before = runtime.checkpoint().clone();
    run(
        &mut runtime,
        5,
        vec![json!({"type":"item","subject":"self","placement":"drop","destination":"previous"})],
        &cfg,
    );
    assert_eq!(runtime.checkpoint(), &before);
    run(
        &mut runtime,
        5,
        vec![
            json!({"type":"item","subject":"item","itemUid":23,"quantity":{"min":1,"max":1},"placement":"drop","destination":{"type":"inventory","owner":"self","spaceUid":12}}),
        ],
        &cfg,
    );
    let parcel = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == 23)
        .unwrap();
    assert_eq!(parcel.location.space, ROOM);
    assert_eq!(parcel.location.position, Position { x: 2, y: 0 });
    let parcel_id = parcel.id;
    let counters = parcel.counters.clone();
    run(
        &mut runtime,
        parcel_id,
        vec![
            json!({"type":"item","subject":"self","placement":"drop","destination":{"type":"parent"}}),
        ],
        &cfg,
    );
    let returned = owner(&runtime.checkpoint().state, parcel_id);
    assert_eq!(returned.location.space, REMOTE);
    assert_eq!(returned.location.position, Position { x: 1, y: 0 });
    assert_eq!(returned.counters, counters);
    assert_eq!(runtime.checkpoint().state.current_space, HOME);
    assert_eq!(
        runtime.checkpoint().state.previous_space,
        before.state.previous_space
    );
    let positioned = json!({"type":"item","subject":"item","itemUid":23,"quantity":{"min":2,"max":2},"placement":"drop","target":{"type":"position","spaceUid":11,"x":1,"y":0}});
    run(&mut runtime, 13, vec![positioned.clone()], &cfg);
    let fresh = runtime.checkpoint().state.find_space(0, 11).unwrap().id;
    let parcels: Vec<_> = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .filter(|item| item.item_uid == 23 && item.location.space == fresh)
        .collect();
    assert_eq!(parcels.len(), 2);
    assert_eq!((value(parcels[0], 6), value(parcels[1], 6)), (0, 0));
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
        .find(|item| item.item_uid == 19 && item.location.space == fresh)
        .unwrap();
    assert_eq!(value(contact, 3), 0);
    // Choose an occupied random origin, then row-first nearest free; never sample only free cells.
    let mut random_initial = initial.clone();
    let mut seed = WorldRandom::new(initial.random).unwrap();
    for _ in 0..4 {
        seed.next_u32();
    }
    random_initial.random = seed.state();
    let mut random_runtime = Runtime::new(random_initial).unwrap();
    random_runtime
        .transact(&cfg, |pinned, draft, random, identity| {
            apply_item(
                draft,
                ItemDropApply {
                    outcome: &ResolvedItemDrop {
                        item_uid: 23,
                        quantity: 1,
                        placement: Placement::Random,
                        destination: Some(DropDestination::Space { space_uid: 11 }),
                        target: None,
                    },
                    origin: &owner(pinned, 13).location,
                    origin_item_id: &13,
                },
                &cfg,
                identity,
                random,
            )
        })
        .unwrap();
    let parcel = random_runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == 23)
        .unwrap();
    assert_eq!(parcel.location.position, Position { x: 0, y: 0 });
    assert_eq!(value(parcel, 6), 0);
    let mut wide_source = source.clone();
    let board = wide_source["spaces"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|space| space["uid"] == 11)
        .unwrap();
    board["width"] = json!(2);
    board["board"] = json!([]);
    let wide_cfg = config(wide_source);
    let mut wide = Runtime::new(initial.clone()).unwrap();
    run(
        &mut wide,
        13,
        vec![
            json!({"type":"item","subject":"item","itemUid":23,"placement":"drop","quantity":{"min":1,"max":1},"target":{"type":"position","spaceUid":11,"x":9_000_000_000_000_000_u64,"y":9_000_000_000_000_000_u64}}),
        ],
        &wide_cfg,
    );
    let parcel = wide
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == 23)
        .unwrap();
    assert_eq!(parcel.location.position, Position { x: 0, y: 0 });
    assert_eq!(wide.checkpoint().identity_cursor, 20);
    let mut cheat_initial = initial.clone();
    Rc::make_mut(&mut cheat_initial.state.spaces).push(
        serde_json::from_value(json!({"id":18,"ownerId":0,"creatingDef":11,"activeDef":11}))
            .unwrap(),
    );
    cheat_initial.identity_cursor = 18;
    let mut cheat = Runtime::new(cheat_initial).unwrap();
    let spawned = cheat
        .transact(&wide_cfg, |_, draft, _, identity| {
            serakki_engine::cheat_spawn::spawn(
                draft,
                &23,
                Some(&BoardLocation {
                    space: 18,
                    position: Position {
                        x: 9_000_000_000_000_000,
                        y: 9_000_000_000_000_000,
                    },
                }),
                true,
                &wide_cfg,
                identity,
            )
        })
        .unwrap();
    assert_eq!(spawned.location.position, Position { x: 0, y: 0 });
    assert_eq!(cheat.checkpoint().identity_cursor, 20);
    let mut capacity = Runtime::new(initial.clone()).unwrap();
    let error = capacity
        .transact(&cfg, |pinned, draft, random, identity| {
            apply_item(
                draft,
                ItemDropApply {
                    outcome: &ResolvedItemDrop {
                        item_uid: 23,
                        quantity: 4_294_967_296,
                        placement: Placement::Random,
                        destination: None,
                        target: None,
                    },
                    origin: &owner(pinned, 13).location,
                    origin_item_id: &13,
                },
                &cfg,
                identity,
                random,
            )
        })
        .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"board:full"})
    );
    assert_eq!(capacity.checkpoint(), &initial);
    let mut self_inventory = RuntimeDraft::new(initial.state.clone());
    let mut cursor = 17;
    let error = apply_self(
        &mut self_inventory,
        &ResolvedSelfDrop {
            owner_item_id: 5,
            placement: Placement::Drop,
            destination: Some(DropDestination::Previous { space: Some(ROOM) }),
        },
        &owner(&initial.state, 5).location,
        &cfg,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut WorldRandom::new(initial.random).unwrap(),
    )
    .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"self-inventory"})
    );
    assert_eq!(self_inventory.state, initial.state);
    assert!(self_inventory.facts.is_empty());
    assert_eq!(cursor, 17);
    let mut gated_source = source;
    gated_source["items"]["23"]["counters"][0]["initial"] = json!(0);
    let gated_cfg = config(gated_source);
    let mut gated = Runtime::new(initial.clone()).unwrap();
    run(&mut gated, 13, vec![positioned.clone()], &gated_cfg);
    let fresh = gated.checkpoint().state.find_space(0, 11).unwrap().id;
    assert_eq!(
        gated
            .checkpoint()
            .state
            .items
            .iter()
            .filter(|item| item.item_uid == 23 && item.location.space == fresh)
            .count(),
        2
    );
    assert!(
        gated
            .events()
            .iter()
            .all(|event| !matches!(event, GameEvent::ItemInteracted { .. }))
    );
    let mut rejected = Runtime::new(initial.clone()).unwrap();
    run(
        &mut rejected,
        13,
        vec![positioned, drop_parcel(4_294_967_296)],
        &cfg,
    );
    assert_eq!(rejected.checkpoint().state, initial.state);
    assert_eq!(rejected.checkpoint().sequence, initial.sequence);
    assert_eq!(rejected.checkpoint().random, initial.random);
    assert_eq!(rejected.checkpoint().identity_cursor, 24);
    assert!(rejected.events().is_empty());
    // Destination failure precedes held admission; fresh initialization consumes numeric IDs.
    let mut held_world = Runtime::new(initial.clone()).unwrap();
    let mover = owner(&initial.state, 13);
    let acquired = held_world
        .transact(&cfg, |_, draft, _, identity| {
            serakki_engine::hold_item::hold(
                draft,
                &serakki_engine::item_reference::BoardItemReference {
                    item_id: mover.id,
                    item_uid: mover.item_uid,
                    location: mover.location.clone(),
                },
                identity,
            )
        })
        .unwrap();
    assert!(matches!(
        acquired,
        serakki_engine::hold_item::HoldResult::Held(_)
    ));
    let held_initial = held_world.checkpoint().clone();
    let mut observed = Vec::new();
    for destination in [
        DropDestination::Previous { space: None },
        DropDestination::Space { space_uid: 11 },
    ] {
        let mut held = Runtime::new(held_initial.clone()).unwrap();
        let error = held
            .transact(&cfg, |pinned, draft, random, identity| {
                apply_self(
                    draft,
                    &ResolvedSelfDrop {
                        owner_item_id: 13,
                        placement: Placement::Drop,
                        destination: Some(destination),
                    },
                    &owner(pinned, 13).location,
                    &cfg,
                    identity,
                    random,
                )
            })
            .unwrap_err();
        let wire = serde_json::to_value(error).unwrap();
        observed.push((
            wire["domainTag"].clone(),
            wire["domainData"].clone(),
            held.checkpoint().identity_cursor - held_initial.identity_cursor,
        ));
        assert_eq!(held.checkpoint().state, held_initial.state);
        assert_eq!(held.checkpoint().random, held_initial.random);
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
            (json!("ItemHeldError"), json!({"itemId":13}), 3)
        ]
    );
    let mut lazy = Runtime::new(initial.clone()).unwrap();
    let error = lazy
        .transact(&cfg, |pinned, draft, random, identity| {
            apply_self(
                draft,
                &ResolvedSelfDrop {
                    owner_item_id: 5,
                    placement: Placement::Drop,
                    destination: Some(DropDestination::Inventory {
                        owner_item_id: 5,
                        owner_is_self: true,
                        space_uid: 11,
                    }),
                },
                &owner(pinned, 5).location,
                &cfg,
                identity,
                random,
            )
        })
        .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"self-inventory"})
    );
    assert_eq!(lazy.checkpoint().identity_cursor, 21);
    assert_eq!(lazy.checkpoint().state, initial.state);
    assert!(lazy.events().is_empty());
    // Numeric Space rows own the path. The indirect child of the carrier is also forbidden.
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let pinned = draft.state.clone();
    let mut cursor = 17;
    let error = relocate_exact(
        &mut draft,
        &5,
        &BoardLocation {
            space: 4,
            position: Position { x: 0, y: 0 },
        },
        &cfg,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
    )
    .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap()["domainData"],
        json!({"reason":"inventory:self"})
    );
    assert_eq!(cursor, 17);
    assert_eq!(draft.state, pinned);
    assert!(draft.facts.is_empty());
}
