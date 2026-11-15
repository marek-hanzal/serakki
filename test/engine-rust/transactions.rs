use serakki_engine::engine_error::{EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_persistence::Checkpoint;
use serakki_engine::game_random::WorldRandom;
use serakki_engine::game_runtime::Runtime;
use serakki_engine::game_worker::Engine;
use serde_json::{Value, json};
use std::rc::Rc;

fn config_source() -> Value {
    json!({
        "groups": [], "counters": [{"uid":40}],
        "start": {"time":720,"currentSpaceUid":10,"initialSpaceUids":[10]},
        "spaces": [{"uid":10,"width":2,"height":1,"board":[]}, {"uid":11,"width":2,"height":1,"board":[]}],
        "items": {"20": {"uid":20,"counters":[{"uid":40,"initial":3,"min":0,"max":10}],
            "production":{"lines":[{"uid":30,"input":[],"runtimeMs":123,"outcome":{"type":"sequence","outcome":[]}}]}
        }}
    })
}
fn checkpoint() -> Checkpoint {
    serde_json::from_value(json!({"sequence":12,"identityCursor":4,"random":[1,2,3,4],"state":{
        "time":720,"entrySeen":false,"cheats":{"everEnabled":false,"speedUpGameplay":false},
        "currentSpace":1,"spaces":[{"id":1,"ownerId":0,"creatingDef":10,"activeDef":10}],
        "items":[{"id":2,"revision":3,"itemUid":20,"location":{"space":1,"position":{"x":0,"y":0}},"counters":{"40":{"value":3,"min":0,"max":10}}}],
        "jobs":[{"id":4,"ownerItemId":2,"productionUid":30,"durationMs":123,"remainingMs":123}]
    }})).expect("Direct numeric transaction checkpoint")
}
fn engine(source: Value, checkpoint: Checkpoint) -> Engine {
    Engine::new(
        checkpoint,
        GameConfig::from_value(source).expect("Functional numeric Config"),
        false,
    )
    .expect("Numeric Engine admission")
}
fn command(engine: &mut Engine, value: Value) -> Value {
    let bytes = serde_json::to_vec(&value).expect("Current numeric request serializes");
    serde_json::to_value(
        engine
            .command(&bytes)
            .expect("Valid JSON returns an Applied envelope"),
    )
    .expect("Applied serializes")
}

// The numeric allocator is outside rollback; gameplay entropy belongs to the one
// outer write. A random-only accepted write still needs canonical publication.
#[test]
fn rejection_discards_staged_world_and_randomness_but_retains_issued_ids() {
    let initial = checkpoint();
    let config = GameConfig::from_value(config_source()).unwrap();
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    let failure: Result<(), _> = runtime.transact(&config, |before, draft, random, identity| {
        assert!(!before.entry_seen);
        draft.state.entry_seen = true;
        assert_eq!(identity.issue()?, 5);
        assert_eq!(random.next_u32(), 11520);
        Err(EngineError::new(ErrorKind::InvalidRuntime, "Rejected tail"))
    });
    assert!(failure.is_err());
    assert_eq!(runtime.checkpoint().state, initial.state);
    assert_eq!(runtime.checkpoint().sequence, 12);
    assert_eq!(runtime.checkpoint().identity_cursor, 5);
    assert_eq!(runtime.checkpoint().random, [1, 2, 3, 4]);
    let draw = runtime
        .transact(&config, |_, _, random, _| Ok(random.next_u32()))
        .unwrap();
    assert_eq!(draw, 11520);
    assert_eq!(runtime.checkpoint().state, initial.state);
    assert_eq!(runtime.checkpoint().sequence, 13);
    assert_eq!(runtime.checkpoint().random, [7, 0, 1026, 12288]);
    let accepted = runtime.checkpoint().clone();
    runtime.transact(&config, |_, _, _, _| Ok(())).unwrap();
    assert_eq!(runtime.checkpoint(), &accepted);
    assert!(runtime.events().is_empty());
    let mut exhausted = initial.clone();
    exhausted.sequence = 9_007_199_254_740_991;
    let mut runtime = Runtime::new(exhausted.clone()).unwrap();
    assert!(
        runtime
            .transact(&config, |_, draft, random, identity| {
                draft.state.entry_seen = true;
                let _ = random.next_u32();
                let _ = identity.issue()?;
                Ok(())
            })
            .is_err()
    );
    assert_eq!(runtime.checkpoint().state, exhausted.state);
    assert_eq!(runtime.checkpoint().random, exhausted.random);
    assert_eq!(runtime.checkpoint().sequence, exhausted.sequence);
    assert_eq!(runtime.checkpoint().identity_cursor, 5);
}

// Exercise actual byte admission, not a schema-only test. Lexical JSON numeric
// forms must not change Number values or move errors onto the wrong call plane.
#[test]
fn byte_admission_keeps_number_values_and_recovers_after_rejected_commands() {
    let input = json!({"config":config_source(),"preferences":{"simpleMode":false,"cheats":false},"initial":{"kind":"restore","checkpoint":checkpoint()}});
    let source = serde_json::to_string(&input)
        .unwrap()
        .replace("\"uid\":20", "\"uid\":2e1")
        .replace("\"identityCursor\":4", "\"identityCursor\":4.0")
        .replace("\"x\":0", "\"x\":-0.0");
    let mut engine = Engine::from_bytes(source.as_bytes())
        .expect("Integral Number encodings share one value contract");
    let before = engine.checkpoint().clone();
    for invalid in [b"{".as_slice(), b"null trailing".as_slice(), &[255]] {
        assert!(matches!(
            engine
                .command(invalid)
                .err()
                .expect("Syntax/UTF8 rejects synchronously")
                .kind,
            ErrorKind::InvalidMessage
        ));
        assert_eq!(engine.checkpoint(), &before);
    }
    let shape = serde_json::to_value(engine.command(br#"{"op":3,"payload":{}}"#).unwrap()).unwrap();
    assert_eq!(shape["outcome"]["error"]["code"], "invalid-message");
    let invalid = command(
        &mut engine,
        json!({"op":"simulation.advance","payload":{"steps":1.5}}),
    );
    assert_eq!(invalid["outcome"]["kind"], "error");
    assert_eq!(engine.checkpoint(), &before);
    let valid_reference =
        json!({"itemId":2,"itemUid":20,"location":{"space":1,"position":{"x":0,"y":0}}});
    for (field, value) in [
        ("itemId", json!(0)),
        ("itemId", json!(9_007_199_254_740_992_u64)),
        ("itemUid", json!(0)),
        ("space", json!(0)),
    ] {
        let mut payload = valid_reference.clone();
        if field == "space" {
            payload["location"]["space"] = value;
        } else {
            payload[field] = value;
        }
        let rejected = command(
            &mut engine,
            json!({"op":"interaction.hold","payload":payload}),
        );
        assert_eq!(rejected["outcome"]["error"]["code"], "invalid-message");
        assert_eq!(engine.checkpoint(), &before);
    }
    let mut missing = valid_reference.clone();
    missing["itemId"] = json!(999);
    assert_eq!(
        command(
            &mut engine,
            json!({"op":"interaction.hold","payload":missing})
        )["outcome"]["result"],
        Value::Null
    );
    let mut stale = valid_reference;
    stale["location"]["position"]["x"] = json!(1);
    assert_eq!(
        command(
            &mut engine,
            json!({"op":"interaction.hold","payload":stale})
        )["outcome"]["result"],
        Value::Null
    );
    assert_eq!(engine.checkpoint(), &before);
    let unknown = command(&mut engine, json!({"op":"missing.operation","payload":{}}));
    assert_eq!(unknown["outcome"]["kind"], "error");
    let ack = command(
        &mut engine,
        json!({"op":"game.acknowledgeEntry","payload":{}}),
    );
    assert_eq!(ack["outcome"]["result"], true);
    assert_eq!(ack["sequence"], 13);
    assert!(ack.get("state").is_none());
    let zero = serde_json::to_value(
        engine
            .command(br#"{"op":"simulation.advance","payload":{"steps":0e0}}"#)
            .unwrap(),
    )
    .unwrap();
    assert_eq!(zero["sequence"], 13);
    assert_eq!(zero["events"], json!([]));
    assert_eq!(zero["outcome"]["result"], Value::Null);
    // Optional diagnostics has its own closed constructor shape; it must not
    // silently admit an absent profile or null and cannot change gameplay.
    let mut observed = input.clone();
    observed["diagnostics"] = json!({"profile":"trace","traceCapacity":0});
    assert_eq!(
        Engine::from_bytes(&serde_json::to_vec(&observed).unwrap())
            .unwrap()
            .checkpoint(),
        &before
    );
    observed["diagnostics"] = Value::Null;
    assert!(Engine::from_bytes(&serde_json::to_vec(&observed).unwrap()).is_err());
    observed["diagnostics"] = json!({"traceCapacity":0});
    assert!(Engine::from_bytes(&serde_json::to_vec(&observed).unwrap()).is_err());
    // A well-formed restore envelope delegates its checkpoint to runtime
    // admission; Counter validation must not become a malformed-message error.
    let mut invalid_checkpoint = input.clone();
    invalid_checkpoint["initial"]["checkpoint"]["state"]["items"][0]["counters"]["40"]["min"] =
        Value::Null;
    let counter_error = Engine::from_bytes(&serde_json::to_vec(&invalid_checkpoint).unwrap())
        .err()
        .expect("Null Counter bound is rejected by checkpoint admission");
    assert_eq!(counter_error.kind, ErrorKind::InvalidRuntime);
    let mut missing_checkpoint = input.clone();
    missing_checkpoint["initial"] = json!({"kind":"restore"});
    assert_eq!(
        Engine::from_bytes(&serde_json::to_vec(&missing_checkpoint).unwrap())
            .err()
            .expect("Restore envelope requires its checkpoint")
            .kind,
        ErrorKind::InvalidMessage
    );
    let mut noncanonical = input;
    let counters = noncanonical["initial"]["checkpoint"]["state"]["items"][0]["counters"]
        .as_object_mut()
        .unwrap();
    let value = counters.remove("40").unwrap();
    counters.insert("040".into(), value);
    assert!(Engine::from_bytes(&serde_json::to_vec(&noncanonical).unwrap()).is_err());

    // The host consumes the exact spawned portable Item, not the placement
    // planner's internal array. Existing paid work belongs to the original owner.
    let enabled = command(
        &mut engine,
        json!({"op":"session.preferences","payload":{"simpleMode":false,"cheats":true}}),
    );
    assert_eq!(enabled["outcome"]["result"], Value::Null);
    let spawned = command(
        &mut engine,
        json!({"op":"cheat.spawnItem","payload":{"itemUid":20,"origin":{"space":1,"position":{"x":1,"y":0}}}}),
    );
    assert_eq!(
        spawned["outcome"],
        json!({"kind":"ok","result":{
            "id":5,"revision":6,"itemUid":20,
            "location":{"space":1,"position":{"x":1,"y":0}},
            "counters":{"40":{"value":3.0,"min":0.0,"max":10.0}}
        }})
    );
    assert_eq!(spawned["identityCursor"], 6);
    assert_eq!(spawned["events"], json!([]));
    assert_eq!(engine.checkpoint().state.items.len(), 2);
    assert_eq!(engine.checkpoint().state.jobs, before.state.jobs);
}

// A second inner step may invalidate a Tick after paid completion, earlier clocks
// and revisions. The one outer transaction must restore every effect and RNG word.
#[test]
fn late_tick_admission_preserves_paid_predecessor_and_consumes_only_ids() {
    let mut source = config_source();
    source["items"]["20"]["production"]["lines"][0]["runtimeMs"] = json!(0);
    source["items"]["20"]["production"]["lines"][0]["outcome"] = json!({"type":"roll","roll":[{"chance":0.5,"outcome":[{"type":"counter","counterUid":40,"delta":1}]}]});
    source["items"]["20"]["conditions"] =
        json!([{"uid":50,"root":{"type":"time","min":720.07,"max":721,"hasHint":false}}]);
    source["items"]["20"]["interval"] = json!([{"uid":60,"intervalMs":100,"type":"sequence","outcome":[{"type":"counter","counterUid":40,"delta":1},{"type":"playlist","playlistUid":999,"available":50}]}]);
    let mut initial = checkpoint();
    initial.state.jobs = Rc::new(Vec::new());
    initial.identity_cursor = 3;
    Rc::make_mut(&mut initial.state.items)[0].schedule =
        Some(serde_json::from_value(json!({"60":{"remainingMs":100}})).unwrap());
    let mut engine = engine(source, initial);
    let started = command(
        &mut engine,
        json!({"op":"production.start","payload":{"origin":{"kind":"tool"},"ownerItemId":2,"productionUid":30}}),
    );
    assert_eq!(started["outcome"]["result"]["id"], 4);
    let paid = engine.checkpoint().clone();
    let failed = command(
        &mut engine,
        json!({"op":"simulation.advance","payload":{"steps":2}}),
    );
    assert_eq!(failed["outcome"]["kind"], "error");
    assert_eq!(engine.checkpoint().state, paid.state);
    assert_eq!(engine.checkpoint().random, paid.random);
    assert_eq!(engine.checkpoint().sequence, paid.sequence);
    assert_eq!(engine.checkpoint().identity_cursor, 7);
    assert_eq!(failed["events"], json!([]));
    assert_eq!(
        command(
            &mut engine,
            json!({"op":"game.acknowledgeEntry","payload":{}})
        )["outcome"]["result"],
        true
    );
    assert_eq!(engine.checkpoint().random, paid.random);
}

// UID and runtime namespaces may coincide, but independently issued live roles
// cannot alias. A live current room alone is insufficient without canonical home.
#[test]
fn checkpoint_admission_rejects_cross_role_aliases_and_missing_home() {
    let initial = checkpoint();
    assert!(
        Engine::new(
            initial.clone(),
            GameConfig::from_value(config_source()).unwrap(),
            false
        )
        .is_ok()
    );
    let mut duplicate = initial.clone();
    Rc::make_mut(&mut duplicate.state.items)[0].revision = 1;
    assert!(
        Engine::new(
            duplicate,
            GameConfig::from_value(config_source()).unwrap(),
            false
        )
        .is_err()
    );
    let mut stale_cursor = initial.clone();
    stale_cursor.identity_cursor = 3;
    assert!(
        Engine::new(
            stale_cursor,
            GameConfig::from_value(config_source()).unwrap(),
            false
        )
        .is_err()
    );
    let mut missing_home = initial;
    let row = &mut Rc::make_mut(&mut missing_home.state.spaces)[0];
    row.creating_def = 11;
    row.active_def = 11;
    let error = Engine::new(
        missing_home,
        GameConfig::from_value(config_source()).unwrap(),
        false,
    )
    .err()
    .expect("Canonical home is required");
    assert_eq!(error.kind, ErrorKind::InvalidRuntime);
    assert_eq!(
        error.message,
        "Started world requires its canonical global home Space."
    );
}

// Fixed vectors bind the cross-language uint32 algorithm and refill-independent
// 32-bit-to-double rule, replacing the removed string-seeded ISAAC contract.
#[test]
fn gameplay_matches_xoshiro128_star_star_1_1_vectors_without_singleton_draws() {
    let mut random = WorldRandom::new([1, 2, 3, 4]).unwrap();
    let mut observed = Vec::new();
    for index in 0..130 {
        let value = random.next_u32();
        if [0, 1, 2, 3, 4, 127, 128, 129].contains(&index) {
            observed.push(value);
        }
    }
    assert_eq!(
        observed,
        [
            11520, 0, 5927040, 70819200, 2031721883, 2883465546, 2965237537, 3189447277
        ]
    );
    let mut random = WorldRandom::new([1, 2, 3, 4]).unwrap();
    assert_eq!(random.inclusive(7, 7).unwrap(), 7);
    assert_eq!(random.index(1).unwrap(), 0);
    assert!(random.index(0).is_err());
    assert!(random.inclusive(8, 7).is_err());
    assert!(random.inclusive(0, 9_007_199_254_740_991).is_err());
    assert!(!random.drawn());
    assert_eq!(random.next_f64(), 11520.0 / 4_294_967_296.0);
    assert_eq!(random.state(), [7, 0, 1026, 12288]);
    assert!(WorldRandom::new([0; 4]).is_err());
}
