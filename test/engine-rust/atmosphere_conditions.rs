use serakki_engine::atmosphere_observation::matches_phase;
use serakki_engine::condition::evaluate_condition_context;
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_persistence::CheckpointState;
use serakki_engine::game_time::GameTime;
use serakki_engine::item_location::{BoardLocation, Position};
use serde_json::{Value, json};
use std::rc::Rc;
#[path = "fixture.rs"]
mod fixture;
const HOME: u64 = 1;
const REMOTE: u64 = 2;
const UNINITIALIZED: u64 = 9999;
fn source() -> Value {
    serde_json::from_str(include_str!("atmosphere-conditions.json"))
        .expect("Synthetic Atmosphere fixture is valid JSON")
}
fn load(source: Value) -> (GameConfig, CheckpointState) {
    (
        GameConfig::from_value(fixture::core(source["config"].clone()))
            .expect("Atmosphere Config and checkpoint decode"),
        serde_json::from_value(source["checkpoint"]["state"].clone())
            .expect("Atmosphere Config and checkpoint decode"),
    )
}
fn origin(x: u64) -> BoardLocation {
    BoardLocation {
        space: HOME,
        position: Position { x, y: 0 },
    }
}
fn evaluate(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    condition: &u32,
) -> bool {
    let subject = facts
        .items
        .iter()
        .find(|item| item.id == 3)
        .expect("Pinned Atmosphere subject and Condition admit evaluation");
    evaluate_condition_context(config, facts, &14, subject, condition, context, &origin(2))
        .expect("Pinned Atmosphere subject and Condition admit evaluation")
}

// Daily phase identity observes pinned clock, not visual blend progress or context time.
#[test]
fn phase_conditions_observe_the_target_through_daily_blends_and_handoffs() {
    // The cold host admission must distinguish the authored lighting frame's `items`
    // metadata from the canonical numeric Item record and accept the same full input.
    let frame = source();
    let engine = serakki_engine::game_worker::Engine::from_bytes(
        &serde_json::to_vec(&json!({
            "config": frame["config"], "preferences": {"simpleMode": false, "cheats": true},
            "initial": {"kind": "restore", "checkpoint": frame["checkpoint"]}
        }))
        .unwrap(),
    )
    .unwrap();
    let expected: serakki_engine::game_persistence::Checkpoint =
        serde_json::from_value(frame["checkpoint"].clone()).unwrap();
    assert_eq!(engine.checkpoint(), &expected);
    let (config, mut facts) = load(source());
    let mut context = facts.clone();
    context.time = GameTime::try_from(0.0).unwrap();
    context.atmosphere_by_space =
        Some(serde_json::from_value(json!({(HOME.to_string()):{"atmosphereUid":7}})).unwrap());
    assert!(evaluate(&config, &facts, &context, &15));
    for (time, expected) in [
        (1409.8999, 10),
        (1409.9, 10),
        (0.0, 10),
        (0.1, 8),
        (689.9999, 8),
        (690.0, 8),
        (719.9999, 8),
        (720.0, 9),
        (1080.0, 10),
    ] {
        facts.time = GameTime::try_from(time).unwrap();
        let selected: Vec<_> = [8, 9, 10]
            .into_iter()
            .filter(|phase| {
                matches_phase(&config, &facts, &context, &HOME, &7, Some(phase)).unwrap()
            })
            .collect();
        assert_eq!(selected, [expected], "Pinned time {time}");
    }
    assert!(!matches_phase(&config, &facts, &context, &UNINITIALIZED, &7, Some(&10)).unwrap());
    assert!(matches_phase(&config, &facts, &context, &REMOTE, &5, Some(&6)).unwrap());
    facts.time = GameTime::try_from(720.0).unwrap();
    assert!(matches_phase(&config, &facts, &context, &HOME, &7, None).unwrap());
    assert!(!matches_phase(&config, &facts, &context, &HOME, &5, None).unwrap());
    context.atmosphere_by_space=Some(serde_json::from_value(json!({(HOME.to_string()):{"atmosphereUid":5,"transition":{"fromAtmosphereUid":7,"duration":2.0,"elapsed":1.0}}})).unwrap());
    assert!(!evaluate(&config, &facts, &context, &15));
    for elapsed in [0.0, 1.0, 2.0] {
        let mut observed = context.clone();
        let mut target = json!({"atmosphereUid":5});
        if elapsed < 2.0 {
            target["transition"] = json!({"fromAtmosphereUid":7,"duration":2.0,"elapsed":elapsed});
        }
        observed.atmosphere_by_space =
            Some(serde_json::from_value(json!({(HOME.to_string()):target})).unwrap());
        for phase in [None, Some(&6)] {
            assert!(matches_phase(&config, &facts, &observed, &HOME, &5, phase).unwrap());
        }
        for phase in [None, Some(&9)] {
            assert!(!matches_phase(&config, &facts, &observed, &HOME, &7, phase).unwrap());
        }
    }
    let mut daily = context.clone();
    daily.atmosphere_by_space=Some(serde_json::from_value(json!({(HOME.to_string()):{"atmosphereUid":7,"transition":{"fromAtmosphereUid":5,"duration":2.0,"elapsed":1.0}}})).unwrap());
    facts.time = GameTime::try_from(690.0).unwrap();
    daily.time = GameTime::try_from(720.0).unwrap();
    assert!(matches_phase(&config, &facts, &daily, &HOME, &7, Some(&8)).unwrap());
    assert!(!matches_phase(&config, &facts, &daily, &HOME, &7, Some(&9)).unwrap());
    assert!(!matches_phase(&config, &facts, &daily, &HOME, &5, None).unwrap());
    assert!(!matches_phase(&config, &facts, &context, &HOME, &7, Some(&8)).unwrap());
    let mut data = source();
    data["checkpoint"]["state"]["atmosphereBySpace"] =
        json!({(HOME.to_string()):{"atmosphereUid":7}});
    data["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|value| value["uid"] == 7)
        .unwrap()["lighting"]["phases"][0]["time"] = json!(0.000149);
    let (config, mut facts) = load(data);
    facts.time = GameTime::try_from(0.0001).unwrap();
    assert!(matches_phase(&config, &facts, &facts, &HOME, &7, Some(&8)).unwrap());
}

// Empty timelines allow an omitted phase. Missing positive refs keep typed diagnostics;
// reserved zero is an admission failure, replacing the obsolete empty-string UID case.
#[test]
fn atmosphere_only_admits_empty_timelines_and_preserves_reference_diagnostics() {
    let mut data = source();
    data["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({"uid":103,"title":"Empty","lighting":{"shadowCapacity":1,"phases":[]}}));
    let conditions = data["config"]["items"]["14"]["conditions"]
        .as_array_mut()
        .unwrap();
    for (uid, atmosphere, phase) in [(100, 103, None), (101, 103, Some(999)), (102, 998, None)] {
        let mut rule =
            json!({"type":"atmosphere-phase","space":{"type":"origin"},"atmosphereUid":atmosphere});
        if let Some(phase) = phase {
            rule["phaseUid"] = json!(phase);
        }
        conditions.push(json!({"uid":uid,"title":"Synthetic observation","root":rule}));
    }
    let mut reserved = data.clone();
    reserved["config"]["items"]["14"]["conditions"][1]["root"]["phaseUid"] = json!(0);
    assert!(GameConfig::from_value(fixture::core(reserved["config"].clone())).is_err());
    let (config, mut facts) = load(data);
    facts.atmosphere_by_space =
        Some(serde_json::from_value(json!({(HOME.to_string()):{"atmosphereUid":103}})).unwrap());
    let before = facts.clone();
    assert!(evaluate(&config, &facts, &facts, &100));
    assert_eq!(facts, before);
    let subject = facts.items.iter().find(|item| item.id == 3).unwrap();
    for (condition, reason, phase) in [
        (101, "missing-atmosphere-phase", Some(999)),
        (102, "missing-atmosphere", None),
    ] {
        let error = evaluate_condition_context(
            &config,
            &facts,
            &14,
            subject,
            &condition,
            &facts,
            &origin(2),
        )
        .unwrap_err();
        let wire = serde_json::to_value(error).unwrap();
        assert_eq!(wire["domainData"]["reason"], reason);
        assert_eq!(
            wire["domainData"].get("phaseUid"),
            phase.map(|value| json!(value)).as_ref()
        );
    }
    assert!(!matches_phase(&config, &facts, &facts, &UNINITIALIZED, &103, None).unwrap());
    let mut context = facts.clone();
    context.atmosphere_by_space=Some(serde_json::from_value(json!({(HOME.to_string()):{"atmosphereUid":103,"transition":{"fromAtmosphereUid":5,"duration":2.0,"elapsed":1.0}}})).unwrap());
    assert!(evaluate(&config, &facts, &context, &100));
    assert!(!matches_phase(&config, &facts, &context, &HOME, &5, None).unwrap());
    // Facts remain pinned; no context front mutates their sparse override receipt.
    assert!(Rc::ptr_eq(
        facts.atmosphere_by_space.as_ref().unwrap(),
        before.atmosphere_by_space.as_ref().unwrap()
    ));
}
