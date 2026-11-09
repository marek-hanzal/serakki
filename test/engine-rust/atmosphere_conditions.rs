use std::rc::Rc;

use serakki_engine_experiment::atmosphere_observation::matches_phase;
use serakki_engine_experiment::condition::evaluate_condition_context;
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::CheckpointState;
use serakki_engine_experiment::game_time::GameTime;
use serakki_engine_experiment::item_location::{BoardLocation, Position};
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;
const UNINITIALIZED: &str = r#"["global","cycle-room"]"#;

fn source() -> Value {
    serde_json::from_str(include_str!("atmosphere-conditions.json"))
        .expect("Synthetic Atmosphere fixture is JSON")
}

fn fixture(source: Value) -> (GameConfig, CheckpointState) {
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Synthetic Atmosphere Config is admitted");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic Atmosphere State is admitted");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (config, state)
}

fn origin(x: u64) -> BoardLocation {
    BoardLocation {
        space: HOME.into(),
        position: Position { x, y: 0 },
    }
}

fn evaluate(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    condition: &str,
) -> bool {
    let subject = facts
        .items
        .iter()
        .find(|item| item.id == "observer")
        .expect("Synthetic observer is present");
    evaluate_condition_context(
        config,
        facts,
        "observer",
        subject,
        condition,
        context,
        &origin(2),
    )
    .expect("Synthetic Condition has admitted context")
}

// Phase identity follows the shared clock even during visual daily blends. Fractional
// midnight phases, instant cuts and context handoffs must keep exact temporal boundaries.
#[test]
fn phase_conditions_observe_the_target_through_daily_blends_and_handoffs() {
    let (config, mut facts) = fixture(source());
    let mut context = facts.clone();
    context.time = GameTime::try_from(0.0).unwrap();
    context.atmosphere_by_space =
        Some(serde_json::from_value(json!({ (HOME): {"atmosphereUid":"cycle"} })).unwrap());
    assert!(evaluate(&config, &facts, &context, "cycle-noon"));
    for (time, expected) in [
        (1409.8999, Some("evening")),
        (1409.9, Some("evening")),
        (0.0, Some("evening")),
        (0.1, Some("night")),
        (689.9999, Some("night")),
        (690.0, Some("night")),
        (719.9999, Some("night")),
        (720.0, Some("noon")),
        (1080.0, Some("evening")),
    ] {
        facts.time = GameTime::try_from(time).unwrap();
        let selected: Vec<_> = ["night", "noon", "evening"]
            .into_iter()
            .filter(|phase| {
                matches_phase(&config, &facts, &context, HOME, "cycle", Some(phase)).unwrap()
            })
            .collect();
        assert_eq!(
            selected,
            expected.into_iter().collect::<Vec<_>>(),
            "Pinned time {time}"
        );
    }
    assert!(
        !matches_phase(
            &config,
            &facts,
            &context,
            UNINITIALIZED,
            "cycle",
            Some("evening")
        )
        .unwrap()
    );
    assert!(matches_phase(&config, &facts, &context, REMOTE, "blue", Some("all-blue")).unwrap());
    facts.time = GameTime::try_from(720.0).unwrap();
    assert!(matches_phase(&config, &facts, &context, HOME, "cycle", None).unwrap());
    assert!(!matches_phase(&config, &facts, &context, HOME, "blue", None).unwrap());
    context.atmosphere_by_space = Some(serde_json::from_value(json!({ (HOME): {
        "atmosphereUid":"blue","transition":{"fromAtmosphereUid":"cycle","duration":2.0,"elapsed":1.0}
    } })).unwrap());
    assert!(!evaluate(&config, &facts, &context, "cycle-noon"));
    for elapsed in [0.0, 1.0, 2.0] {
        let mut observed = context.clone();
        let mut target = json!({"atmosphereUid":"blue"});
        if elapsed < 2.0 {
            target["transition"] =
                json!({"fromAtmosphereUid":"cycle","duration":2.0,"elapsed":elapsed});
        }
        observed.atmosphere_by_space =
            Some(serde_json::from_value(json!({(HOME):target})).unwrap());
        for phase in [None, Some("all-blue")] {
            assert!(matches_phase(&config, &facts, &observed, HOME, "blue", phase).unwrap());
        }
        for phase in [None, Some("noon")] {
            assert!(!matches_phase(&config, &facts, &observed, HOME, "cycle", phase).unwrap());
        }
    }
    // A target daily blend does not delay phase identity; context time cannot replace pinned facts.
    let mut daily = context.clone();
    daily.atmosphere_by_space = Some(serde_json::from_value(json!({(HOME): {
        "atmosphereUid":"cycle", "transition":{"fromAtmosphereUid":"blue","duration":2.0,"elapsed":1.0}
    }})).unwrap());
    facts.time = GameTime::try_from(690.0).unwrap();
    daily.time = GameTime::try_from(720.0).unwrap();
    assert!(matches_phase(&config, &facts, &daily, HOME, "cycle", Some("night")).unwrap());
    assert!(!matches_phase(&config, &facts, &daily, HOME, "cycle", Some("noon")).unwrap());
    assert!(!matches_phase(&config, &facts, &daily, HOME, "blue", None).unwrap());
    assert!(!matches_phase(&config, &facts, &context, HOME, "cycle", Some("night")).unwrap());

    // Raw authored phase precision belongs to GameTime admission, unlike the duration.
    // A phase that normalizes to 0.0001 is already settled at that exact pinned time.
    let mut source = source();
    source["state"]["atmosphereBySpace"] = json!({(HOME): {"atmosphereUid":"cycle"}});
    source["config"]["atmospheres"]
        .as_array_mut()
        .expect("Atmospheres exist")
        .iter_mut()
        .find(|atmosphere| atmosphere["uid"] == "cycle")
        .expect("Cycle exists")["lighting"]["phases"][0]["time"] = json!(0.000149);
    let (config, mut facts) = fixture(source);
    facts.time = GameTime::try_from(0.0001).expect("Pinned clock is admitted");
    assert!(
        matches_phase(&config, &facts, &facts, HOME, "cycle", Some("night"))
            .expect("Phase time normalizes before sampling")
    );
}

// The separate Rust decoder/admission path must accept omission, including no phases,
// without accepting a broken explicit reference or emitting an invented phase diagnostic.
#[test]
fn atmosphere_only_admits_empty_timelines_and_preserves_reference_diagnostics() {
    let mut source = source();
    source["config"]["atmospheres"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid": "empty", "title": "Empty", "lighting": {"shadowCapacity": 1, "phases": []}
        }));
    let conditions = source["config"]["items"]["observer"]["conditions"]
        .as_array_mut()
        .unwrap();
    for (uid, atmosphere, phase) in [
        ("only", "empty", None),
        ("broken-phase", "empty", Some("missing")),
        ("empty-string", "empty", Some("")),
        ("broken-atmosphere", "missing", None),
    ] {
        let mut rule = json!({"type":"atmosphere-phase", "space":{"type":"origin"}, "atmosphereUid":atmosphere});
        if let Some(phase) = phase {
            rule["phaseUid"] = json!(phase);
        }
        conditions.push(json!({"uid":uid, "title":uid, "root":rule}));
    }
    let (config, mut facts) = fixture(source);
    facts.atmosphere_by_space =
        Some(serde_json::from_value(json!({(HOME): {"atmosphereUid":"empty"}})).unwrap());
    let before = facts.clone();
    assert!(evaluate(&config, &facts, &facts, "only"));
    assert_eq!(facts, before);
    let subject = facts
        .items
        .iter()
        .find(|item| item.id == "observer")
        .unwrap();
    for (condition, reason, phase) in [
        ("broken-phase", "missing-atmosphere-phase", Some("missing")),
        ("empty-string", "missing-atmosphere-phase", Some("")),
        ("broken-atmosphere", "missing-atmosphere", None),
    ] {
        let error = evaluate_condition_context(
            &config,
            &facts,
            "observer",
            subject,
            condition,
            &facts,
            &origin(2),
        )
        .unwrap_err();
        let wire = serde_json::to_value(error).unwrap();
        assert_eq!(wire["domainData"]["reason"], json!(reason));
        assert_eq!(
            wire["domainData"].get("phaseUid"),
            phase.map(|phase| json!(phase)).as_ref()
        );
    }
    assert!(!matches_phase(&config, &facts, &facts, UNINITIALIZED, "empty", None).unwrap());
    let mut context = facts.clone();
    context.atmosphere_by_space = Some(serde_json::from_value(json!({(HOME): {
        "atmosphereUid":"empty", "transition":{"fromAtmosphereUid":"blue", "duration":2.0, "elapsed":1.0}
    }})).unwrap());
    assert!(evaluate(&config, &facts, &context, "only"));
    assert!(!matches_phase(&config, &facts, &context, HOME, "blue", None).unwrap());
}
