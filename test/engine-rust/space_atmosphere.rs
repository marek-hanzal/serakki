use serakki_engine::atmosphere::{advance, transition};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::Checkpoint;
use serakki_engine::game_runtime::RuntimeDraft;
use serakki_engine::production_job::start_line;
use serakki_engine::resolve_space_instance::{ResolvedSpace, SpaceResolution, resolve};
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serakki_engine::space_reset::reset;
use serde_json::Value;
use std::rc::Rc;
#[path = "fixture.rs"]
mod fixture;
const HOME: u64 = 1;
const REMOTE: u64 = 2;
fn source() -> (GameConfig, RuntimeDraft, u64) {
    let value: Value = serde_json::from_str(include_str!("space-atmosphere.json"))
        .expect("Synthetic Space fixture and numeric checkpoint decode");
    let checkpoint: Checkpoint = serde_json::from_value(value["checkpoint"].clone())
        .expect("Synthetic Space fixture and numeric checkpoint decode");
    (
        GameConfig::from_value(fixture::core(value["config"].clone()))
            .expect("Synthetic Space fixture and numeric checkpoint decode"),
        RuntimeDraft::new(checkpoint.state),
        checkpoint.identity_cursor,
    )
}
fn room(
    draft: &mut RuntimeDraft,
    uid: u32,
    owner: Option<u64>,
    config: &GameConfig,
    cursor: &mut u64,
) -> ResolvedSpace {
    let mut identity = RuntimeIdAllocator::new(cursor)
        .expect("Requested synthetic Space resolves under a valid numeric cursor");
    match resolve(draft, &uid, owner.as_ref(), config, &mut identity)
        .expect("Requested synthetic Space resolves under a valid numeric cursor")
    {
        SpaceResolution::Resolved(room) => room,
        SpaceResolution::OwnerRetired { owner_item_id } => {
            panic!("Expected live owner {owner_item_id}")
        }
    }
}

#[test]
fn atmosphere_retarget_and_all_room_progress_preserve_duration_and_room_independence() {
    let (config, mut draft, mut cursor) = source();
    transition(&mut draft.state, &REMOTE, &6, 5.0, &config).unwrap();
    transition(&mut draft.state, &HOME, &5, 0.07501, &config).unwrap();
    let instances = draft.state.spaces.clone();
    advance(&mut draft.state, &instances).unwrap();
    let pinned = draft.state.clone();
    transition(&mut draft.state, &HOME, &5, 0.0, &config).unwrap();
    assert_eq!(draft.state, pinned);
    transition(&mut draft.state, &HOME, &6, 0.07501, &config).unwrap();
    assert_eq!(
        draft.state.atmosphere_by_space.as_ref().unwrap()[&HOME]
            .transition
            .as_ref()
            .unwrap()
            .from_atmosphere_uid,
        5
    );
    for _ in 0..2 {
        advance(&mut draft.state, &instances).unwrap();
    }
    let states = draft.state.atmosphere_by_space.as_ref().unwrap();
    assert_eq!(states[&HOME].transition.as_ref().unwrap().elapsed, 0.075);
    assert_eq!(states[&HOME].transition.as_ref().unwrap().duration, 0.07501);
    assert_eq!(states[&REMOTE].transition.as_ref().unwrap().elapsed, 0.1125);
    advance(&mut draft.state, &instances).unwrap();
    assert!(
        draft.state.atmosphere_by_space.as_ref().unwrap()[&HOME]
            .transition
            .is_none()
    );
    assert_eq!(
        draft.state.atmosphere_by_space.as_ref().unwrap()[&HOME].atmosphere_uid,
        6
    );
    assert_eq!(draft.state.time, pinned.time);
    assert!(draft.facts.is_empty());
    let restored: serakki_engine::game_persistence::CheckpointState =
        serde_json::from_value(serde_json::to_value(&draft.state).unwrap()).unwrap();
    assert_eq!(
        restored.atmosphere_by_space,
        draft.state.atmosphere_by_space
    );
    let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
    reset(&mut draft, &REMOTE, &8, &config, &mut identity).unwrap();
    transition(&mut draft.state, &REMOTE, &6, 0.0, &config).unwrap();
    assert_eq!(
        draft
            .state
            .atmosphere_by_space
            .as_ref()
            .unwrap()
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        [HOME, REMOTE]
    );
    assert_eq!(
        pinned.atmosphere_by_space.as_ref().unwrap()[&HOME].atmosphere_uid,
        5
    );
}

// The canonical Space row replaces both old ownership maps. Its creating address,
// first initialization order and zero-ID revisit must survive active-definition reset.
#[test]
fn lazy_inventory_initializes_in_authored_order_once_and_keeps_its_creating_binding() {
    let (config, mut draft, mut cursor) = source();
    let created = room(&mut draft, 9, Some(3), &config, &mut cursor);
    assert_eq!(created.space, 8);
    assert_eq!(cursor, 13);
    assert!(matches!(
        created.facts.as_slice(),
        [EngineFact::Event(GameEvent::SpaceReset { .. })]
    ));
    let children: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.location.space == 8)
        .map(|item| {
            (
                item.item_uid,
                item.location.position.x,
                item.id,
                item.revision,
            )
        })
        .collect();
    assert_eq!(children, [(16, 1, 9, 10), (13, 0, 11, 12)]);
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == 3)
        .unwrap()
        .clone();
    assert_eq!(owner.revision, 13);
    draft.state.current_space = 8;
    let facts = reset(
        &mut draft,
        &8,
        &10,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
    )
    .unwrap();
    assert!(!facts.iter().any(|fact| matches!(
        fact,
        EngineFact::Event(GameEvent::CurrentSpaceChanged { .. })
    )));
    assert_eq!(draft.state.current_space, 8);
    let row = draft.state.space(&8).unwrap();
    assert_eq!((row.owner_id, row.creating_def, row.active_def), (3, 9, 10));
    assert_eq!(
        draft.state.items.iter().find(|item| item.id == 3).unwrap(),
        &owner
    );
    let pinned = draft.state.clone();
    let before_cursor = cursor;
    let revisited = room(&mut draft, 9, Some(3), &config, &mut cursor);
    assert_eq!(revisited.space, 8);
    assert!(revisited.facts.is_empty());
    assert_eq!(draft.state, pinned);
    assert_eq!(cursor, before_cursor);
    let global = room(&mut draft, 9, None, &config, &mut cursor);
    assert_ne!(global.space, 8);
    assert_eq!(draft.state.find_space(0, 9).unwrap().id, global.space);
    let next = room(&mut draft, 10, Some(3), &config, &mut cursor);
    assert_eq!(draft.state.find_space(3, 10).unwrap().id, next.space);
    assert_eq!(
        draft
            .state
            .spaces
            .iter()
            .map(|row| row.id)
            .collect::<Vec<_>>(),
        [HOME, REMOTE, 8, global.space, next.space]
    );
    assert!(pinned.find_space(3, 10).is_none());
    let before = cursor;
    assert!(matches!(
        resolve(
            &mut draft,
            &9,
            Some(&999),
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap()
        )
        .unwrap(),
        SpaceResolution::OwnerRetired { owner_item_id: 999 }
    ));
    assert_eq!(cursor, before);
    let hold = RuntimeIdAllocator::new(&mut cursor)
        .unwrap()
        .issue()
        .unwrap();
    let index = draft
        .state
        .items
        .iter()
        .position(|item| item.id == 3)
        .unwrap();
    Rc::make_mut(&mut draft.state.items)[index].item_hold_id = Some(hold);
    let before = cursor;
    assert_eq!(room(&mut draft, 9, Some(3), &config, &mut cursor).space, 8);
    assert_eq!(cursor, before);
    assert!(
        resolve(
            &mut draft,
            &8,
            Some(&3),
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap()
        )
        .is_err()
    );
    assert_eq!(cursor, before);
}

// Nested destruction retires paid descendants and sparse fronts silently, while
// retaining the unrelated peer and rebuilding the same canonical home row.
#[test]
fn reset_discards_nested_work_and_evacuates_to_the_rebuilt_existing_home() {
    let (config, mut draft, mut cursor) = source();
    let interior_space = room(&mut draft, 9, Some(3), &config, &mut cursor).space;
    let interior = draft
        .state
        .items
        .iter()
        .find(|item| item.location.space == interior_space && item.item_uid == 13)
        .unwrap()
        .id;
    let nested = room(&mut draft, 9, Some(interior), &config, &mut cursor).space;
    for (id, recipe) in [(3, 12), (interior, 15)] {
        start_line(
            &mut draft,
            &id,
            &recipe,
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        )
        .unwrap();
    }
    for space in [HOME, interior_space, nested, REMOTE] {
        transition(&mut draft.state, &space, &5, 1.0, &config).unwrap();
    }
    draft.state.current_space = nested;
    let peer = draft
        .state
        .items
        .iter()
        .find(|item| item.id == 5)
        .unwrap()
        .clone();
    let peer_job = draft.state.jobs[0].clone();
    let old_ids: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.id != 5)
        .map(|item| item.id)
        .collect();
    let facts = reset(
        &mut draft,
        &HOME,
        &10,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
    )
    .unwrap();
    assert_eq!(draft.state.current_space, HOME);
    assert_eq!(draft.state.previous_space, Some(REMOTE));
    assert_eq!(draft.state.space_definition(&HOME), Some(&10));
    assert_eq!(draft.state.space(&HOME).unwrap().creating_def, 7);
    assert_eq!(draft.state.spaces.len(), 2);
    assert_eq!(draft.state.jobs.as_slice(), std::slice::from_ref(&peer_job));
    assert_eq!(
        draft.state.items.iter().find(|item| item.id == 5).unwrap(),
        &peer
    );
    assert_eq!(draft.state.items.len(), 2);
    assert_eq!(
        draft
            .state
            .atmosphere_by_space
            .as_ref()
            .unwrap()
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        [REMOTE]
    );
    assert!(
        matches!(facts.first(),Some(EngineFact::Event(GameEvent::CurrentSpaceChanged{previous_space,current_space,destroyed_space_uid}))if *previous_space==nested&&*current_space==HOME&&*destroyed_space_uid==Some(9))
    );
    let removed: Vec<_> = facts
        .iter()
        .filter_map(|fact| {
            if let EngineFact::Event(GameEvent::ItemRemoved { snapshot }) = fact {
                Some(snapshot.id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(removed, old_ids);
    assert_eq!(facts.len(), old_ids.len() + 2);
    assert!(
        matches!(facts.last(),Some(EngineFact::Event(GameEvent::SpaceReset{space,space_uid}))if *space==HOME&&*space_uid==10)
    );
    assert!(
        !facts
            .iter()
            .any(|fact| matches!(fact, EngineFact::Event(GameEvent::JobAborted { .. })))
    );
    // A named reset only addresses a previously issued global row. The blocked
    // child still consumes its Interval phase and the accepted outer RNG draw.
    let mut probe: Value = serde_json::from_str(include_str!("space-atmosphere.json")).unwrap();
    probe["config"]["items"]["11"]["interval"] = serde_json::json!([{
        "uid":100,"intervalMs":150,"type":"roll","roll":[{
            "chance":0.5,"outcome":[{"type":"space-reset","targetSpaceUid":9,"spaceUid":10}]
        }]
    }]);
    for item in probe["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap()
    {
        item["schedule"] =
            serde_json::json!({"100":{"remainingMs":if item["id"] == 3 {50} else {150}}});
    }
    probe["checkpoint"]["state"]["jobs"] = serde_json::json!([]);
    let config = GameConfig::from_value(fixture::core(probe["config"].clone())).unwrap();
    let before: Checkpoint = serde_json::from_value(probe["checkpoint"].clone()).unwrap();
    let mut runtime = serakki_engine::game_runtime::Runtime::new(before.clone()).unwrap();
    runtime
        .transact_settled(&config, |_, draft, random, identity| {
            serakki_engine::game_tick::replay(draft, 100, &config, identity, random)
        })
        .unwrap();
    let after = runtime.checkpoint();
    assert_eq!(after.sequence, before.sequence + 1);
    assert_eq!(after.identity_cursor, before.identity_cursor);
    assert_eq!(after.random, [7, 0, 1026, 12288]);
    assert_eq!(after.state.time, before.state.time.advance_step());
    assert_eq!(after.state.spaces, before.state.spaces);
    assert!(after.state.find_space(0, 9).is_none());
    assert_eq!(
        after.state.items[0].schedule.as_ref().unwrap()[&100].remaining_ms,
        100
    );
    assert_eq!(
        after.state.items[0].revision,
        before.state.items[0].revision
    );
    assert!(runtime.events().is_empty());
}
