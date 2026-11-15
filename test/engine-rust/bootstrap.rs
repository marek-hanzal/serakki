use serakki_engine::condition::evaluate_condition;
use serakki_engine::engine_error::ErrorKind;
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_persistence::Checkpoint;
use serakki_engine::game_runtime::Runtime;
use serakki_engine::game_worker::Engine;
use serakki_engine::outcome::apply_outcome_plan;
use serakki_engine::outcome_program::OutputTable;
use serakki_engine::outcome_result::OutcomeStatus;
use serde_json::{Value, json};
use std::rc::Rc;

fn config_source() -> Value {
    json!({
        "groups":[],"counters":[{"uid":1}],
        "start":{"time":720,"currentSpaceUid":5,"initialSpaceUids":[6,5]},
        "music":{"defaultPlaylistUid":2,"playlists":{"2":{}}},
        "atmospheres":[{"uid":3},{"uid":4}],
        "items":{
            "8":{"uid":8,"counters":[{"uid":1,"min":0,"max":10,"initial":7}],
                "interval":[{"uid":10,"intervalMs":500,"type":"sequence","outcome":[]}],
                "production":{"lines":[{"uid":11,"input":[],"runtimeMs":900,"outcome":{"type":"sequence","outcome":[]}}]}},
            "9":{"uid":9}
        },
        "spaces":[
            {"uid":5,"width":4,"height":1,"mask":[{"x":3,"y":0}],"board":[{"itemUid":8,"x":0,"y":0}]},
            {"uid":6,"width":3,"height":1,"board":[{"itemUid":9,"x":2,"y":0}]},
            {"uid":7,"width":2,"height":1,"board":[]}
        ]
    })
}
fn saved_checkpoint() -> Value {
    json!({"sequence":31,"identityCursor":8,"random":[99,1,2,3],"state":{
        "time":17.1234,"entrySeen":true,"cheats":{"everEnabled":true,"speedUpGameplay":false},
        "currentSpace":1,"previousSpace":2,"currentPlaylistUid":2,
        "spaces":[{"id":1,"ownerId":0,"creatingDef":5,"activeDef":5},{"id":2,"ownerId":3,"creatingDef":7,"activeDef":6}],
        "atmosphereBySpace":{"1":{"atmosphereUid":4,"transition":{"fromAtmosphereUid":3,"duration":0.07501,"elapsed":0.0375}}},
        "items":[
            {"id":3,"revision":4,"itemHoldId":8,"itemUid":8,"location":{"space":1,"position":{"x":0,"y":0}},
                "counters":{"1":{"value":2.3,"min":0,"max":10}},"schedule":{"10":{"remainingMs":17}}},
            {"id":5,"revision":6,"itemUid":9,"location":{"space":2,"position":{"x":2,"y":0}}}
        ],
        "jobs":[{"id":7,"ownerItemId":3,"productionUid":11,"durationMs":900,"remainingMs":375}]
    }})
}
fn from_source(
    config: Value,
    initial: Value,
) -> Result<Engine, serakki_engine::engine_error::EngineError> {
    Engine::from_bytes(&serde_json::to_vec(&json!({"config":config,"preferences":{"simpleMode":false,"cheats":false},"initial":initial})).expect("Current numeric session source serializes"))
}
fn command(engine: &mut Engine, value: Value) -> Value {
    serde_json::to_value(
        engine
            .command(
                &serde_json::to_vec(&value)
                    .expect("Numeric bootstrap command returns a serializable Applied result"),
            )
            .expect("Numeric bootstrap command returns a serializable Applied result"),
    )
    .expect("Numeric bootstrap command returns a serializable Applied result")
}

// Startup's authored room order owns every allocation. A late missing room may
// consume earlier IDs, but cannot publish its earlier occupants or reset facts.
#[test]
fn startup_has_a_separate_empty_checkpoint_and_one_atomic_ordered_initialization() {
    let mut engine =
        from_source(config_source(), json!({"kind":"new","random":[1,2,3,4]})).unwrap();
    let initial = engine.checkpoint().clone();
    assert_eq!(initial.sequence, 0);
    assert_eq!(initial.identity_cursor, 0);
    assert_eq!(initial.state.current_space, 0);
    assert!(initial.state.spaces.is_empty());
    assert!(initial.state.items.is_empty());
    assert_eq!(initial.state.current_playlist_uid, Some(2));
    let started = command(&mut engine, json!({"op":"game.start","payload":{}}));
    assert_eq!(started["outcome"]["result"], Value::Null);
    let state = &engine.checkpoint().state;
    assert_eq!(engine.checkpoint().sequence, 1);
    assert_eq!(engine.checkpoint().identity_cursor, 6);
    assert_eq!(state.current_space, 4);
    assert_eq!(state.previous_space, None);
    assert_eq!(
        state
            .spaces
            .iter()
            .map(|row| (row.id, row.owner_id, row.creating_def, row.active_def))
            .collect::<Vec<_>>(),
        [(1, 0, 6, 6), (4, 0, 5, 5)]
    );
    assert_eq!(
        state
            .items
            .iter()
            .map(|item| (item.id, item.revision))
            .collect::<Vec<_>>(),
        [(2, 3), (5, 6)]
    );
    assert_eq!(
        state.items[1].schedule.as_ref().unwrap()[&10].remaining_ms,
        500
    );
    assert_eq!(
        started["events"],
        json!([
            {"type":"space:reset","space":1,"spaceUid":6},
            {"type":"space:reset","space":4,"spaceUid":5},
            {"type":"current-space:changed","previousSpace":0,"currentSpace":4}
        ])
    );
    let committed = engine.checkpoint().clone();
    assert_eq!(
        command(&mut engine, json!({"op":"game.start","payload":{}}))["outcome"]["kind"],
        "error"
    );
    assert_eq!(engine.checkpoint(), &committed);
    let mut config = config_source();
    config["start"]["initialSpaceUids"] = json!([6, 999, 5]);
    let mut rejected = from_source(config, json!({"kind":"new","random":[1,2,3,4]})).unwrap();
    let failed = command(&mut rejected, json!({"op":"game.start","payload":{}}));
    assert_eq!(failed["outcome"]["kind"], "error");
    assert_eq!(failed["events"], json!([]));
    assert_eq!(rejected.checkpoint().state, initial.state);
    assert_eq!(rejected.checkpoint().identity_cursor, 3);
    assert_eq!(rejected.checkpoint().sequence, 0);
    assert_eq!(rejected.checkpoint().random, [1, 2, 3, 4]);
    for initial_uids in [json!([5, 5]), json!([6])] {
        let mut config = config_source();
        config["start"]["initialSpaceUids"] = initial_uids;
        assert!(from_source(config, json!({"kind":"new","random":[1,2,3,4]})).is_err());
    }
}

// Full resume snapshots retain gestures and revisions. The save producer clears
// gestures explicitly; restore never draws replacement revisions or identities.
#[test]
fn checkpoint_restore_preserves_rooms_paid_work_revisions_cursor_and_randomness() {
    let saved = saved_checkpoint();
    let mut engine = from_source(
        config_source(),
        json!({"kind":"restore","checkpoint":saved}),
    )
    .unwrap();
    assert_eq!(
        engine.checkpoint(),
        &serde_json::from_value::<Checkpoint>(saved.clone()).unwrap()
    );
    assert_eq!(engine.checkpoint().state.items[0].item_hold_id, Some(8));
    let original = engine.checkpoint().clone();
    assert_eq!(
        command(
            &mut engine,
            json!({"op":"interaction.release","payload":{"itemId":3,"holdId":8}})
        )["outcome"]["result"],
        Value::Null
    );
    assert_eq!(engine.checkpoint().sequence, 32);
    assert_eq!(engine.checkpoint().identity_cursor, 8);
    assert_eq!(engine.checkpoint().state.items[0].revision, 4);
    assert_eq!(engine.checkpoint().random, original.random);
    let mut portable = saved.clone();
    portable["state"]["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("itemHoldId");
    let mut loaded = from_source(
        config_source(),
        json!({"kind":"restore","checkpoint":portable}),
    )
    .unwrap();
    assert_eq!(loaded.checkpoint().state.items[0].revision, 4);
    assert_eq!(loaded.checkpoint().identity_cursor, 8);
    let held = command(
        &mut loaded,
        json!({"op":"interaction.hold","payload":{"itemId":3,"itemUid":8,"location":{"space":1,"position":{"x":0,"y":0}}}}),
    );
    assert_eq!(held["outcome"]["result"], json!({"itemId":3,"holdId":9}));
    assert_eq!(loaded.checkpoint().state.items[0].revision, 4);
    assert_eq!(loaded.checkpoint().random, original.random);
    assert_eq!(loaded.checkpoint().state.jobs, original.state.jobs);
    assert_eq!(loaded.checkpoint().state.spaces, original.state.spaces);
    assert_eq!(
        loaded.checkpoint().state.items[0].schedule,
        original.state.items[0].schedule
    );
    assert_eq!(
        loaded.checkpoint().state.atmosphere_by_space,
        original.state.atmosphere_by_space
    );
}

// Keep Counter/GameTime's existing Number normalization. Preparing a normalized
// zero delta must preserve exact receipts and consume no numeric identity.
#[test]
fn numeric_admission_normalizes_start_restore_conditions_and_zero_delta_without_events() {
    let mut config = config_source();
    config["start"]["time"] = json!(1439.99999);
    config["items"]["8"]["counters"][0] = json!({"uid":1,"initial":-0.005,"min":-10,"max":10});
    let mut fresh = from_source(config, json!({"kind":"new","random":[1,2,3,4]})).unwrap();
    command(&mut fresh, json!({"op":"game.start","payload":{}}));
    assert_eq!(f64::from(fresh.checkpoint().state.time), 0.0);
    let item = &fresh.checkpoint().state.items[1];
    assert_eq!(item.counters.as_ref().unwrap()[&1].value.hundredths(), 0);
    let mut signed_zero = saved_checkpoint();
    signed_zero["state"]["time"] = json!(-0.0);
    signed_zero["state"]["items"][0]["counters"]["1"] = json!({"value":-0.0,"min":-0.0,"max":0.0});
    let zero = from_source(
        config_source(),
        json!({"kind":"restore","checkpoint":signed_zero}),
    )
    .unwrap();
    let receipt = &zero.checkpoint().state.items[0].counters.as_ref().unwrap()[&1];
    for value in [receipt.value, receipt.min.unwrap(), receipt.max.unwrap()] {
        assert_eq!(f64::from(value).to_bits(), 0);
    }
    assert_eq!(f64::from(zero.checkpoint().state.time).to_bits(), 0);
    let mut config = config_source();
    config["items"]["8"]["conditions"] = json!([{"uid":12,"root":{"type":"counter","counterUid":1,"min":1.234,"max":1.234,"hasHint":false}}]);
    let prepared = GameConfig::from_value(config.clone()).unwrap();
    let mut saved = saved_checkpoint();
    saved["state"]["time"] = json!(17.12345);
    saved["state"]["items"][0]["counters"]["1"]["value"] = json!(1.234);
    saved["state"]["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("itemHoldId");
    let restored =
        from_source(config.clone(), json!({"kind":"restore","checkpoint":saved})).unwrap();
    let state = &restored.checkpoint().state;
    assert_eq!(f64::from(state.time), 17.1234);
    assert_eq!(
        state.items[0].counters.as_ref().unwrap()[&1]
            .value
            .hundredths(),
        123
    );
    assert!(evaluate_condition(&prepared, state, &state.items[0], &12).unwrap());
    let before = restored.checkpoint().clone();
    let mut runtime = Runtime::new(before.clone()).unwrap();
    let plan: OutputTable = serde_json::from_value(
        json!({"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":0.004}]}),
    )
    .unwrap();
    let result = runtime
        .transact(&prepared, |before, draft, random, identity| {
            apply_outcome_plan(
                draft,
                before,
                &before.items[0],
                &plan,
                &prepared,
                identity,
                random,
            )
        })
        .unwrap();
    assert_eq!(result, OutcomeStatus::Accepted);
    assert_eq!(runtime.checkpoint(), &before);
    assert!(runtime.events().is_empty());
    for raw in [json!(1000000.001), Value::Null] {
        let mut invalid = saved_checkpoint();
        invalid["state"]["items"][0]["counters"]["1"]["value"] = raw;
        assert!(
            from_source(
                config.clone(),
                json!({"kind":"restore","checkpoint":invalid})
            )
            .is_err()
        );
    }
}

// Invalid current-format restore data is rejected rather than repaired by room
// initialization, default counters, cleared holds, or newly minted revisions.
#[test]
fn restore_admits_exact_live_identities_definitions_and_positive_schedule_phases() {
    let mut missing = saved_checkpoint();
    missing["state"]["items"][0]["itemUid"] = json!(999);
    let error = from_source(
        config_source(),
        json!({"kind":"restore","checkpoint":missing}),
    )
    .err()
    .unwrap();
    assert!(matches!(error.kind, ErrorKind::Domain(_)));
    for field in ["revision", "id"] {
        let mut invalid = saved_checkpoint();
        invalid["state"]["items"][0]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert!(
            from_source(
                config_source(),
                json!({"kind":"restore","checkpoint":invalid})
            )
            .is_err()
        );
    }
    let mut phase = saved_checkpoint();
    phase["state"]["items"][0]["schedule"]["10"]["remainingMs"] = json!(0);
    assert!(
        from_source(
            config_source(),
            json!({"kind":"restore","checkpoint":phase})
        )
        .is_err()
    );
    let mut duplicate = saved_checkpoint();
    duplicate["state"]["items"][0]["itemHoldId"] = json!(7);
    assert!(
        from_source(
            config_source(),
            json!({"kind":"restore","checkpoint":duplicate})
        )
        .is_err()
    );
    let mut wrong_current: Checkpoint = serde_json::from_value(saved_checkpoint()).unwrap();
    wrong_current.state.current_space = 0;
    assert!(
        Engine::new(
            wrong_current,
            GameConfig::from_value(config_source()).unwrap(),
            false
        )
        .is_err()
    );
    let mut state: Checkpoint = serde_json::from_value(saved_checkpoint()).unwrap();
    Rc::make_mut(&mut state.state.items)[0].item_hold_id = None;
    assert!(
        Engine::new(
            state,
            GameConfig::from_value(config_source()).unwrap(),
            false
        )
        .is_ok()
    );
}
