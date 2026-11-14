use std::rc::Rc;

use serakki_engine::atmosphere::{advance, transition};
use serakki_engine::engine_error::EngineError;
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::CheckpointState;
use serakki_engine::game_runtime::RuntimeDraft;
use serakki_engine::job::{Job, JobFields};
use serakki_engine::resolve_space_instance::{
    ResolvedSpace, SpaceResolution, instance_id, resolve,
};
use serakki_engine::runtime_identity::RuntimeIdentity;
use serakki_engine::space_reset::reset;
use serde_json::Value;

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;

fn fixture() -> (GameConfig, RuntimeDraft) {
    let source: Value = serde_json::from_str(include_str!("space-atmosphere.json"))
        .expect("Synthetic Space/Atmosphere fixture must be valid JSON");
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Synthetic Space/Atmosphere Config must decode");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic Space/Atmosphere State must decode");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (config, RuntimeDraft::new(state))
}

fn resolved(result: Result<SpaceResolution, EngineError>) -> ResolvedSpace {
    match result.expect("Synthetic Space resolution must succeed") {
        SpaceResolution::Resolved(space) => space,
        SpaceResolution::OwnerRetired { owner_item_id } => {
            panic!("Expected a live owner, got {owner_item_id}")
        }
    }
}

// AtmosphereOutcome TS proves these semantics for TS only. Rust must retain arbitrary f64
// duration while quantizing accepted progress, and must not restart a same-target front.
#[test]
fn atmosphere_retarget_and_all_room_progress_preserve_duration_and_room_independence() {
    let (config, mut draft) = fixture();
    transition(&mut draft.state, REMOTE, "cold", 5.0, &config).unwrap();
    transition(&mut draft.state, HOME, "warm", 0.07501, &config).unwrap();
    let instances = draft.state.space_uid_by_instance.clone();
    advance(&mut draft.state, &instances).unwrap();
    let pinned = draft.state.clone();
    let pinned_json = serde_json::to_value(&pinned).unwrap();
    transition(&mut draft.state, HOME, "warm", 0.0, &config).unwrap();
    assert_eq!(draft.state, pinned);
    transition(&mut draft.state, HOME, "cold", 0.07501, &config).unwrap();
    let selected = &draft.state.atmosphere_by_space.as_ref().unwrap()[HOME];
    assert_eq!(
        selected.transition.as_ref().unwrap().from_atmosphere_uid,
        "warm"
    );
    for _ in 0..2 {
        advance(&mut draft.state, &instances).unwrap();
    }
    let states = draft.state.atmosphere_by_space.as_ref().unwrap();
    assert_eq!(states[HOME].transition.as_ref().unwrap().elapsed, 0.075);
    assert_eq!(states[HOME].transition.as_ref().unwrap().duration, 0.07501);
    assert_eq!(states[REMOTE].transition.as_ref().unwrap().elapsed, 0.1125);
    advance(&mut draft.state, &instances).unwrap();
    assert!(
        draft.state.atmosphere_by_space.as_ref().unwrap()[HOME]
            .transition
            .is_none()
    );
    assert_eq!(
        draft.state.atmosphere_by_space.as_ref().unwrap()[HOME].atmosphere_uid,
        "cold"
    );
    assert_eq!(draft.state.time, pinned.time);
    assert_eq!(serde_json::to_value(&pinned).unwrap(), pinned_json);
    assert!(draft.facts.is_empty());
    let restored: CheckpointState =
        serde_json::from_value(serde_json::to_value(&draft.state).unwrap()).unwrap();
    assert_eq!(
        restored.atmosphere_by_space,
        draft.state.atmosphere_by_space
    );
    assert_eq!(
        restored
            .atmosphere_by_space
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [REMOTE, HOME]
    );
    let mut identity = RuntimeIdentity::new("atmosphere-reset");
    reset(&mut draft, REMOTE, "remote", None, &config, &mut identity).unwrap();
    transition(&mut draft.state, REMOTE, "cold", 0.0, &config).unwrap();
    assert_eq!(
        draft
            .state
            .atmosphere_by_space
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [HOME, REMOTE]
    );
    assert_eq!(serde_json::to_value(&pinned).unwrap(), pinned_json);
}

// Existing Inventory/reset TS scenarios do not prove Rust's identity allocation or binding
// lifetime. Lazy admission must not replay contents after active-definition reset.
#[test]
fn lazy_inventory_initializes_in_authored_order_once_and_keeps_its_creating_binding() {
    let (config, mut draft) = fixture();
    let mut identity = RuntimeIdentity::new("spaces");
    let created = resolved(resolve(
        &mut draft,
        "room",
        Some("owner"),
        &config,
        &mut identity,
    ));
    let room = instance_id("room", Some("owner"));
    assert_eq!(created.space, room);
    assert!(matches!(
        created.facts.as_slice(),
        [EngineFact::Event(GameEvent::SpaceReset { .. })]
    ));
    let children: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.location.space == room)
        .collect();
    assert_eq!(
        children
            .iter()
            .map(|item| (
                item.item_uid.as_str(),
                item.location.position.x,
                item.id.as_str()
            ))
            .collect::<Vec<_>>(),
        [
            ("token", 1, "runtime:item:spaces:1"),
            ("seed", 0, "runtime:item:spaces:3")
        ]
    );
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == "owner")
        .unwrap()
        .clone();
    assert_eq!(owner.revision, "revision:spaces:5");
    assert_eq!(owner.inventories.as_ref().unwrap()["room"], room);
    draft.state.current_space = room.clone();
    let facts = reset(
        &mut draft,
        &room,
        "replacement",
        None,
        &config,
        &mut identity,
    )
    .unwrap();
    assert!(!facts.iter().any(|fact| matches!(
        fact,
        EngineFact::Event(GameEvent::CurrentSpaceChanged { .. })
    )));
    assert_eq!(draft.state.current_space, room);
    assert_eq!(draft.state.space_uid_by_instance[&room], "replacement");
    assert_eq!(
        draft
            .state
            .items
            .iter()
            .find(|item| item.id == "owner")
            .unwrap(),
        &owner
    );
    let pinned = draft.state.clone();
    let revisited = resolved(resolve(
        &mut draft,
        "room",
        Some("owner"),
        &config,
        &mut identity,
    ));
    assert_eq!(revisited.space, room);
    assert!(revisited.facts.is_empty());
    assert_eq!(draft.state, pinned);
    let global = resolved(resolve(&mut draft, "room", None, &config, &mut identity));
    assert_ne!(global.space, room);
    assert_eq!(draft.state.space_uid_by_instance[&global.space], "room");
    assert_eq!(
        draft
            .state
            .space_uid_by_instance
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [HOME, REMOTE, &room, &global.space]
    );
    let next = resolved(resolve(
        &mut draft,
        "replacement",
        Some("owner"),
        &config,
        &mut identity,
    ));
    let bindings = draft
        .state
        .items
        .iter()
        .find(|item| item.id == "owner")
        .unwrap()
        .inventories
        .as_ref()
        .unwrap();
    assert_eq!(
        bindings.keys().map(String::as_str).collect::<Vec<_>>(),
        ["room", "replacement"]
    );
    assert_eq!(bindings["replacement"], next.space);
    assert_eq!(
        draft
            .state
            .space_uid_by_instance
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [HOME, REMOTE, &room, &global.space, &next.space]
    );
    assert_eq!(
        pinned
            .items
            .iter()
            .find(|item| item.id == "owner")
            .unwrap()
            .inventories
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["room"]
    );
    assert!(matches!(
        resolve(&mut draft, "room", Some("retired"), &config, &mut identity).unwrap(),
        SpaceResolution::OwnerRetired { owner_item_id } if owner_item_id == "retired"
    ));
}

// resetSpaceRuntimeFx.lifecycle and Inventory.evacuation cannot exercise the independent Rust
// cleanup. Nested reset must retire all work/history while preserving the existing home/peer.
#[test]
fn reset_discards_nested_work_and_evacuates_to_the_rebuilt_existing_home() {
    let (config, mut draft) = fixture();
    let mut identity = RuntimeIdentity::new("nested");
    let room = resolved(resolve(
        &mut draft,
        "room",
        Some("owner"),
        &config,
        &mut identity,
    ))
    .space;
    let interior = draft
        .state
        .items
        .iter()
        .find(|item| item.location.space == room && item.item_uid == "seed")
        .unwrap()
        .id
        .clone();
    let nested = resolved(resolve(
        &mut draft,
        "room",
        Some(&interior),
        &config,
        &mut identity,
    ))
    .space;
    for (id, recipe) in [("owner", "carrier-idle"), (&interior, "seed-idle")] {
        Rc::make_mut(&mut draft.state.jobs).push(Job::from(JobFields {
            id: format!("job:{id}"),
            owner_item_id: id.into(),
            production_uid: recipe.into(),
            duration_ms: 1000,
            remaining_ms: 400,
        }));
    }
    for space in [HOME, room.as_str(), nested.as_str(), REMOTE] {
        transition(&mut draft.state, space, "warm", 1.0, &config).unwrap();
    }
    draft.state.current_space = nested.clone();
    let peer = draft
        .state
        .items
        .iter()
        .find(|item| item.id == "peer")
        .unwrap()
        .clone();
    let peer_job = draft.state.jobs[0].clone();
    let old_ids: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.id != "peer")
        .map(|item| item.id.clone())
        .collect();
    // Alias rows outside discarded rooms retire silently by the same exact IDs.
    for id in ["owner", interior.as_str()] {
        let mut alias = draft
            .state
            .items
            .iter()
            .find(|item| item.id == id)
            .unwrap()
            .clone();
        alias.location.space = REMOTE.into();
        Rc::make_mut(&mut draft.state.items).push(alias);
    }
    let facts = reset(
        &mut draft,
        HOME,
        "replacement",
        None,
        &config,
        &mut identity,
    )
    .unwrap();
    assert_eq!(draft.state.current_space, HOME);
    assert_eq!(draft.state.previous_space.as_deref(), Some(REMOTE));
    assert_eq!(draft.state.space_uid_by_instance[HOME], "replacement");
    assert_eq!(draft.state.space_uid_by_instance.len(), 2);
    assert_eq!(draft.state.jobs.as_slice(), std::slice::from_ref(&peer_job));

    assert_eq!(
        draft
            .state
            .items
            .iter()
            .find(|item| item.id == "peer")
            .unwrap(),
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
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [REMOTE]
    );
    assert!(
        matches!(facts.first(), Some(EngineFact::Event(GameEvent::CurrentSpaceChanged { previous_space, current_space, destroyed_space_uid }))
        if previous_space == &nested && current_space == HOME && destroyed_space_uid.as_deref() == Some("room"))
    );
    let removed: Vec<_> = facts
        .iter()
        .filter_map(|fact| {
            if let EngineFact::Event(GameEvent::ItemRemoved { snapshot }) = fact {
                snapshot["id"].as_str()
            } else {
                None
            }
        })
        .collect();
    assert_eq!(
        removed,
        old_ids.iter().map(String::as_str).collect::<Vec<_>>()
    );
    assert!(
        matches!(facts.last(), Some(EngineFact::Event(GameEvent::SpaceReset { space, space_uid })) if space == HOME && space_uid == "replacement")
    );
    assert_eq!(facts.len(), old_ids.len() + 2);
}
