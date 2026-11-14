use serakki_engine::condition::evaluate_condition;
use serakki_engine::counter_state_issue::CounterStateIssueReason;
use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::Runtime;
use serakki_engine::game_start::start;
use serakki_engine::game_tick::replay;
use serakki_engine::inventory_issue::InventoryIssueReason;
use serakki_engine::item_location::{BoardLocation, Position};
use serakki_engine::new_game_runtime::from_config;
use serakki_engine::outcome_attempt::attempt;
use serakki_engine::restore_state::from_state;
use serakki_engine::runtime_check_result::{RuntimeCheckIssue, RuntimeIssuePathPart};
use serakki_engine::runtime_identity::{IdentityReplayStatus, RuntimeIdentity};
use serakki_engine::schedule_issue::ScheduleIssueReason;
use serakki_engine::start_spec::StartSpec;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;
const ROOM: &str = r#"["inventory","owner","pocket"]"#;

fn config_source() -> Value {
    json!({
        "groups": [],
        "counters": [{"uid":"fuel", "title":"Fuel"}],
        "start": { "time": 720, "currentSpaceUid": "home", "initialSpaceUids": ["remote", "home"] },
        "music": { "defaultPlaylistUid": "quiet", "playlists": { "quiet": { "tracks": [] } } },
        "atmospheres": [{ "uid": "cold" }, { "uid": "warm" }],
        "items": {
            "tool": {
                "uid": "tool", "counters": [{ "uid": "fuel", "min": 0, "max": 10, "initial": 7 }],
                "interval": [{ "uid": "pulse", "intervalMs": 500 }],
                "production": { "lines": [{ "uid": "work", "input": [], "runtimeMs": 900, "outcome": { "type": "sequence", "outcome": [] } }] }
            },
            "token": { "uid": "token" }
        },
        "spaces": [
            { "uid": "home", "width": 4, "height": 1, "mask": [{ "x": 3, "y": 0 }],
              "board": [{ "itemUid": "tool", "x": 0, "y": 0 }] },
            { "uid": "remote", "width": 3, "height": 1,
              "board": [{ "itemUid": "token", "x": 2, "y": 0 }] },
            { "uid": "pocket", "width": 2, "height": 1, "board": [] }
        ]
    })
}

fn saved_state() -> Value {
    json!({
        "time": 17.1234,
        "cheats": { "everEnabled": true, "speedUpGameplay": false },
        "currentSpace": HOME, "previousSpace": ROOM, "currentPlaylistUid": "quiet",
        "spaceUidByInstance": { HOME: "home", ROOM: "remote" },
        "atmosphereBySpace": { HOME: { "atmosphereUid": "warm", "transition": {
            "fromAtmosphereUid": "cold", "duration": 0.07501, "elapsed": 0.0375
        }}},
        "items": [
            { "id": "owner", "itemUid": "tool",
              "location": { "space": HOME, "position": { "x": 0, "y": 0 } },
              "counters": { "fuel": { "value": 2.3, "min": 0.0, "max": 10.0 } }, "inventories": { "pocket": ROOM },
              "schedule": { "pulse": { "remainingMs": 17, "pulseSequence": 9 } },
              "interactionSequence": 11 },
            { "id": "child", "itemUid": "token",
              "location": { "space": ROOM, "position": { "x": 2, "y": 0 } } }
        ],
        "jobs": [{ "id": "paid", "ownerItemId": "owner", "productionUid": "work", "durationMs": 900, "remainingMs": 375 }]
    })
}

// Existing reset/transaction suites never start from an independently created empty world.
// Startup must publish the authored room order once, or abandon every earlier room on failure.
#[test]
fn startup_has_a_separate_empty_checkpoint_and_one_atomic_ordered_initialization() {
    let source = config_source();
    let config =
        GameConfig::from_value(source.clone()).expect("Synthetic bootstrap fixture must succeed");
    let start_spec: StartSpec = serde_json::from_value(source["start"].clone())
        .expect("Synthetic bootstrap fixture must succeed");
    let mut silent = source.clone();
    silent["music"]
        .as_object_mut()
        .unwrap()
        .remove("defaultPlaylistUid");
    let silent = GameConfig::from_value(silent).unwrap();
    let silent = from_config(&start_spec, &silent)
        .expect("A fresh world without a default playlist is silent");
    assert!(silent.current_playlist_uid.is_none());
    assert!(
        serde_json::to_value(silent)
            .unwrap()
            .get("currentPlaylistUid")
            .is_none()
    );
    let initial = Checkpoint {
        sequence: 0,
        state: from_config(&start_spec, &config).expect("Synthetic bootstrap fixture must succeed"),
    };
    assert!(initial.state.items.is_empty());
    assert_eq!(initial.state.current_playlist_uid.as_deref(), Some("quiet"));
    assert!(initial.state.space_uid_by_instance.is_empty());
    assert_eq!(initial.state.current_space, HOME);
    let mut runtime = Runtime::new(initial.clone(), "bootstrap")
        .expect("Synthetic bootstrap fixture must succeed");
    let mut identity = RuntimeIdentity::new("unused");
    identity.begin_replay(
        ["remote-id", "remote-rev", "home-id", "home-rev"]
            .map(str::to_owned)
            .to_vec(),
    );
    runtime
        .transact(&config, |_, draft, _| {
            start(draft, &start_spec, &config, &mut identity)
        })
        .expect("Synthetic bootstrap fixture must succeed");
    let receipt = identity.finish_replay();
    assert_eq!(receipt.status, IdentityReplayStatus::Matched);
    assert_eq!(receipt.consumed, 4);
    assert_eq!(runtime.checkpoint().sequence, 1);
    let items = &runtime.checkpoint().state.items;
    assert_eq!(
        items
            .iter()
            .map(|item| (item.id.as_str(), item.revision.as_str()))
            .collect::<Vec<_>>(),
        [
            ("runtime:item:remote-id", "revision:remote-rev"),
            ("runtime:item:home-id", "revision:home-rev"),
        ]
    );
    assert_eq!(
        items[1]
            .schedule
            .as_ref()
            .expect("Synthetic bootstrap fixture must succeed")["pulse"]
            .remaining_ms,
        500
    );
    assert_eq!(
        serde_json::to_value(runtime.events()).expect("Synthetic bootstrap fixture must succeed"),
        json!([
            { "type": "space:reset", "space": REMOTE, "spaceUid": "remote" },
            { "type": "space:reset", "space": HOME, "spaceUid": "home" }
        ])
    );
    let committed = runtime.checkpoint().clone();
    identity.begin_replay(Vec::new());
    let error = runtime
        .transact(&config, |_, draft, _| {
            start(draft, &start_spec, &config, &mut identity)
        })
        .expect_err("Synthetic bootstrap must reject");
    assert!(
        matches!(error.kind, ErrorKind::Domain(domain) if matches!(*domain, DomainError::RuntimeNotEmpty { item_count: 2 }))
    );
    assert_eq!(identity.finish_replay().consumed, 0);
    assert_eq!(runtime.checkpoint(), &committed);

    let mut rejected = Runtime::new(initial.clone(), "bootstrap")
        .expect("Synthetic bootstrap fixture must succeed");
    let mut failing = start_spec.clone();
    failing.initial_space_uids = vec!["remote".into(), "missing".into()];
    identity.begin_replay(vec!["discarded-id".into(), "discarded-rev".into()]);
    assert!(
        rejected
            .transact(&config, |_, draft, _| start(
                draft,
                &failing,
                &config,
                &mut identity
            ))
            .is_err()
    );
    assert_eq!(identity.finish_replay().consumed, 2);
    assert_eq!(rejected.checkpoint(), &initial);
    assert!(rejected.events().is_empty());

    // Empty startup is structurally equal to its temporary predecessor. Canonical admission
    // must still reject its uninitialized current instance before any publication.
    let mut empty_start = start_spec;
    empty_start.initial_space_uids.clear();
    identity.begin_replay(Vec::new());
    let error = rejected
        .transact(&config, |_, draft, _| {
            start(draft, &empty_start, &config, &mut identity)
        })
        .expect_err("An empty initial Space list cannot publish an uninitialized world");
    assert!(matches!(&error.kind, ErrorKind::Domain(domain)
        if matches!(domain.as_ref(), DomainError::RuntimeInvalid { .. })));
    assert_eq!(identity.finish_replay().consumed, 0);
    assert_eq!(rejected.checkpoint(), &initial);
    assert!(rejected.events().is_empty());

    // Fresh equipment uses authored string order and the same integer prefix as
    // hydrated records. Updates/deletion must preserve order and pinned Item values.
    let mut records = config_source();
    records["items"]["token"]["counters"] = json!([]);
    for uid in ["z", "a", "4294967295", "10", "2"] {
        records["counters"]
            .as_array_mut()
            .unwrap()
            .push(json!({"uid":uid,"title":uid}));
        records["items"]["token"]["counters"]
            .as_array_mut()
            .unwrap()
            .push(json!({"uid":uid,"min":0,"max":10,"initial":1}));
    }
    let records = GameConfig::from_value(records).unwrap();
    identity.begin_replay(vec!["record-item".into(), "record-revision".into()]);
    let mut created = serakki_engine::create_runtime_item::create(
        "token",
        BoardLocation {
            space: HOME.into(),
            position: Position { x: 0, y: 0 },
        },
        &records,
        &mut identity,
    )
    .unwrap();
    assert_eq!(identity.finish_replay().consumed, 2);
    let pinned = created.clone();
    let counters = created.counters.as_mut().unwrap();
    assert_eq!(
        counters.keys().map(String::as_str).collect::<Vec<_>>(),
        ["2", "10", "z", "a", "4294967295"]
    );
    let mut changed = counters["z"].clone();
    changed.value = serakki_engine::counter::CounterNumber::from_hundredths(200).unwrap();
    assert!(counters.insert("z".into(), changed).is_some());
    assert_eq!(
        counters.keys().map(String::as_str).collect::<Vec<_>>(),
        ["2", "10", "z", "a", "4294967295"]
    );
    let value = counters.remove("a").unwrap();
    counters.insert("a".into(), value);
    assert_eq!(
        counters.keys().map(String::as_str).collect::<Vec<_>>(),
        ["2", "10", "z", "4294967295", "a"]
    );
    let value = counters.remove("2").unwrap();
    counters.insert("2".into(), value);
    counters.retain(|uid, _| uid != "z");
    assert_eq!(
        counters.keys().map(String::as_str).collect::<Vec<_>>(),
        ["2", "10", "4294967295", "a"]
    );
    assert_eq!(
        pinned
            .counters
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["2", "10", "z", "a", "4294967295"]
    );
    let wire = serde_json::to_value(&created).unwrap();
    assert_eq!(
        wire["counters"]
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["2", "10", "4294967295", "a"]
    );
}

// TS restore tests cannot prove Rust retains paid work/saved Interval phases without invoking
// fresh constructors, nor that the recorded hydration tape mints exactly one revision per Item.
#[test]
fn original_save_hydrates_receipts_rooms_paid_work_and_revisions_without_initialization() {
    let config =
        GameConfig::from_value(config_source()).expect("Synthetic bootstrap fixture must succeed");
    let source = saved_state();
    let mut identity = RuntimeIdentity::new("unused");
    identity.begin_replay(vec!["owner-hydration".into(), "child-hydration".into()]);
    let state = from_state(source.clone(), &config, &mut identity)
        .expect("Synthetic bootstrap fixture must succeed");
    let receipt = identity.finish_replay();
    assert_eq!(receipt.status, IdentityReplayStatus::Matched);
    assert_eq!(receipt.consumed, 2);
    assert_eq!(state.items[0].revision, "revision:owner-hydration");
    assert_eq!(state.items[1].revision, "revision:child-hydration");
    let mut expected = source.clone();
    expected["entrySeen"] = json!(false);
    assert_eq!(
        serde_json::to_value(&state).expect("Synthetic bootstrap fixture must succeed"),
        expected
    );
    assert_eq!(source, saved_state());

    let mut omitted = source.clone();
    omitted["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("counters");
    let absent = from_state(omitted, &config, &mut identity).unwrap();
    assert!(absent.items[0].counters.is_none());
    let mut invalid = source.clone();
    invalid["items"][0]["counters"] = Value::Null;
    identity.begin_replay(vec!["unused-owner".into(), "unused-child".into()]);
    let error = from_state(invalid, &config, &mut identity)
        .expect_err("Explicit null must not erase saved Counter equipment");
    assert!(matches!(error.kind, ErrorKind::InvalidRuntime));
    let receipt = identity.finish_replay();
    assert_eq!(receipt.consumed, 0);
    assert_eq!(receipt.status, IdentityReplayStatus::Unused);

    let mut checkpoint = source.clone();
    checkpoint["entrySeen"] = json!(false);
    checkpoint["items"][0]["counters"] = Value::Null;
    assert!(serde_json::from_value::<CheckpointState>(checkpoint.clone()).is_err());
    checkpoint["items"][0]
        .as_object_mut()
        .unwrap()
        .remove("counters");
    assert!(
        serde_json::from_value::<CheckpointState>(checkpoint)
            .unwrap()
            .items[0]
            .counters
            .is_none()
    );

    // Omission is valid once for this portable owner. Each present optional field must
    // reject null before revision draws, rather than silently erase state during hydration.
    let portable = json!({
        "time":17.1234,"entrySeen":false,"cheats":{"everEnabled":false,"speedUpGameplay":false},
        "currentSpace":HOME,"spaceUidByInstance":{HOME:"home"},"jobs":[],
        "items":[{"id":"token","itemUid":"token","location":{"space":HOME,"position":{"x":0,"y":0}}}]
    });
    let restored = from_state(portable.clone(), &config, &mut identity).unwrap();
    assert_eq!(serde_json::to_value(&restored).unwrap(), portable);
    assert!(serde_json::from_value::<CheckpointState>(portable.clone()).is_ok());
    for (owner, field) in [
        ("/items/0", "counters"),
        ("/items/0", "inventories"),
        ("/items/0", "schedule"),
        ("/items/0", "interactionSequence"),
        ("", "currentPlaylistUid"),
        ("", "previousSpace"),
        ("", "atmosphereBySpace"),
        (r#"/atmosphereBySpace/["global","home"]"#, "transition"),
    ] {
        let mut invalid = portable.clone();
        if field == "transition" {
            invalid["atmosphereBySpace"] = json!({HOME:{"atmosphereUid":"warm"}});
        }
        invalid
            .pointer_mut(owner)
            .unwrap()
            .as_object_mut()
            .unwrap()
            .insert(field.into(), Value::Null);
        identity.begin_replay(vec!["unused-token".into()]);
        let error = from_state(invalid.clone(), &config, &mut identity).unwrap_err();
        assert!(matches!(error.kind, ErrorKind::InvalidRuntime), "{field}");
        let receipt = identity.finish_replay();
        assert_eq!(receipt.consumed, 0, "{field}");
        assert_eq!(receipt.status, IdentityReplayStatus::Unused, "{field}");
        assert!(
            serde_json::from_value::<CheckpointState>(invalid).is_err(),
            "{field}"
        );
    }
    for atmosphere_by_space in [
        json!({HOME:{"atmosphereUid":"warm","transition":{
            "fromAtmosphereUid":"cold","duration":0,"elapsed":0
        }}}),
        json!({HOME:{"atmosphereUid":"warm","transition":{
            "fromAtmosphereUid":"cold","duration":1,"elapsed":1
        }}}),
        json!({HOME:{"atmosphereUid":""}}),
        json!({HOME:{"atmosphereUid":"warm","transition":{
            "fromAtmosphereUid":"","duration":1,"elapsed":0
        }}}),
        json!({"":{"atmosphereUid":"warm"}}),
    ] {
        let mut invalid = expected.clone();
        invalid["atmosphereBySpace"] = atmosphere_by_space.clone();
        identity.begin_replay(Vec::new());
        let error = from_state(invalid.clone(), &config, &mut identity)
            .expect_err("Invalid Atmosphere shape must reject before hydration");
        assert!(
            matches!(error.kind, ErrorKind::InvalidRuntime),
            "{atmosphere_by_space}"
        );
        let receipt = identity.finish_replay();
        assert_eq!(
            receipt.status,
            IdentityReplayStatus::Matched,
            "{atmosphere_by_space}"
        );
        assert_eq!(receipt.consumed, 0, "{atmosphere_by_space}");
        assert!(
            serde_json::from_value::<CheckpointState>(invalid).is_err(),
            "{atmosphere_by_space}"
        );
    }

    // Portable scalar failures must precede all hydration draws, even when the
    // equivalent native receipt would instead fail later catalogue admission.
    for (path, value) in [
        ("/items/0/id", json!("")),
        ("/items/0/itemUid", json!("")),
        ("/items/0/location/space", json!("")),
        (
            "/items/0/location/position/x",
            json!(9_007_199_254_740_992_u64),
        ),
        (
            "/items/0/interactionSequence",
            json!(9_007_199_254_740_992_u64),
        ),
        ("/items/0/counters", json!({"":{"value":1,"min":0}})),
        ("/items/0/inventories", json!({"":ROOM})),
        ("/items/0/inventories", json!({"pocket":""})),
        (
            "/items/0/schedule",
            json!({"":{"remainingMs":1,"pulseSequence":0}}),
        ),
        ("/items/0/schedule/pulse/remainingMs", json!(0)),
        (
            "/items/0/schedule/pulse/remainingMs",
            json!(9_007_199_254_740_992_u64),
        ),
        (
            "/items/0/schedule/pulse/pulseSequence",
            json!(9_007_199_254_740_992_u64),
        ),
        ("/currentSpace", json!("")),
        ("/previousSpace", json!("")),
        ("/currentPlaylistUid", json!("")),
        ("/spaceUidByInstance", json!({"":"home"})),
        ("/spaceUidByInstance", json!({HOME:""})),
        ("/jobs/0/id", json!("")),
        ("/jobs/0/ownerItemId", json!("")),
        ("/jobs/0/productionUid", json!("")),
        ("/jobs/0/durationMs", json!(9_007_199_254_740_992_u64)),
        ("/jobs/0/remainingMs", json!(9_007_199_254_740_992_u64)),
    ] {
        let mut invalid = source.clone();
        *invalid.pointer_mut(path).expect("The saved scalar exists") = value;
        identity.begin_replay(vec!["unused-owner".into(), "unused-child".into()]);
        let error = from_state(invalid, &config, &mut identity)
            .expect_err("Invalid portable scalars must reject before hydration");
        assert!(matches!(error.kind, ErrorKind::InvalidRuntime), "{path}");
        let receipt = identity.finish_replay();
        assert_eq!(receipt.consumed, 0, "{path}");
        assert_eq!(receipt.status, IdentityReplayStatus::Unused, "{path}");
    }
}

// Admission must normalize saved/authored fractions before Conditions or no-op decisions.
// Otherwise an exact gate can refuse the same logical value and a zero delta can emit work.
#[test]
fn numeric_admission_normalizes_start_restore_conditions_and_zero_delta_without_events() {
    const RAW_COUNTER: f64 = 5.000000000000001;
    const RAW_TIME: f64 = 1439.9999999999998;
    let mut source = config_source();
    source["start"]["time"] = json!(RAW_TIME);
    source["items"]["tool"]["counters"][0] =
        json!({ "uid": "fuel", "min": RAW_COUNTER, "max": 10, "initial": RAW_COUNTER });
    source["items"]["tool"]["interval"][0] =
        json!({ "uid": "pulse", "intervalMs": 500, "type": "sequence", "outcome": [] });
    source["items"]["tool"]["conditions"] = json!([
        { "uid": "exact-five", "root": { "type": "counter", "counterUid": "fuel", "min": 5, "max": 5 } },
        { "uid": "midnight", "root": { "type": "time", "min": 0, "max": 0 } }
    ]);
    let config =
        GameConfig::from_value(source.clone()).expect("Neighbor-valued Config must decode");
    let start_spec: StartSpec =
        serde_json::from_value(source["start"].clone()).expect("Neighbor-valued start must decode");
    let mut identity = RuntimeIdentity::new("neighbor");
    let mut fresh = Runtime::new(
        Checkpoint {
            sequence: 0,
            state: from_config(&start_spec, &config).expect("Fresh clock must normalize"),
        },
        "neighbor",
    )
    .expect("Fresh Runtime must initialize");
    fresh
        .transact(&config, |_, draft, _| {
            start(draft, &start_spec, &config, &mut identity)
        })
        .expect("Fresh values must normalize before startup admission");
    let fresh_state =
        serde_json::to_value(&fresh.checkpoint().state).expect("Fresh state serializes");
    assert_eq!(fresh_state["time"].as_f64(), Some(0.0));
    assert_eq!(
        fresh_state["items"][1]["counters"]["fuel"]["value"].as_f64(),
        Some(5.0)
    );

    let mut saved = saved_state();
    saved["time"] = json!(RAW_TIME);
    saved["items"][0]["counters"]["fuel"]["value"] = json!(RAW_COUNTER);
    let state = from_state(saved.clone(), &config, &mut identity)
        .expect("Saved neighbors and authored bounds must normalize before admission");
    assert!(
        evaluate_condition(&config, &state, &state.items[0], "exact-five")
            .expect("Counter rule must observe the normalized saved value")
    );
    assert!(
        evaluate_condition(&config, &state, &state.items[0], "midnight")
            .expect("Rounded midnight must wrap during admission")
    );
    assert_eq!(
        serde_json::to_value(&state).expect("Restored state serializes")["items"][0]["counters"]["fuel"]
            ["value"].as_f64(),
        Some(5.0)
    );
    let mut runtime = Runtime::new(Checkpoint { sequence: 0, state }, "neighbor")
        .expect("Restored Runtime must initialize");
    let before = runtime.checkpoint().clone();
    identity.begin_replay(Vec::new());
    runtime.transact(&config, |_, draft, _| {
        attempt(draft, 0, &json!({ "type": "sequence", "outcome": [{ "type": "counter", "counterUid": "fuel", "delta": 0 }] }), None, "normalize", &config, &mut identity)
    }).expect("A zero delta over an admitted Counter must remain unchanged");
    let receipt = identity.finish_replay();
    assert_eq!(receipt.status, IdentityReplayStatus::Matched);
    assert_eq!(receipt.consumed, 0);
    assert_eq!(runtime.checkpoint(), &before);
    assert!(runtime.events().is_empty());
    runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 100, &config, &mut identity)
        })
        .expect("Tick advances the already normalized clock");
    assert_eq!(f64::from(runtime.checkpoint().state.time), 0.0375);

    // Non-noise fractions use JS half ties toward +infinity, including canonical positive
    // zero. Restore is the boundary: no extra precision may escape into the Runtime.
    source["items"]["tool"]["counters"][0]["min"] = json!(-10);
    let signed = GameConfig::from_value(source).expect("Signed Counter bounds must decode");
    saved["time"] = json!(17.123456789);
    saved["items"][0]["counters"]["fuel"]["min"] = json!(-10);
    for (value, expected) in [(-1.125, -1.12_f64), (-0.005, 0.0_f64)] {
        saved["items"][0]["counters"]["fuel"]["value"] = json!(value);
        let state = from_state(saved.clone(), &signed, &mut identity)
            .expect("Extra decimal precision must normalize rather than reject");
        assert_eq!(
            f64::from(state.items[0].counters.as_ref().expect("Counter survives")["fuel"].value)
                .to_bits(),
            expected.to_bits()
        );
        assert_eq!(f64::from(state.time), 17.1235);
    }

    // Intrinsic receipt failures precede revision draws; catalogue references remain a
    // later Runtime check. An empty tape distinguishes this from post-hydration rejection.
    for counter in [
        json!({ "value": 5 }),
        json!({ "value": 5, "min": 6, "max": 4 }),
        json!({ "value": 11, "min": 0, "max": 10 }),
    ] {
        let mut invalid = saved_state();
        invalid["items"][0]["counters"]["fuel"] = counter.clone();
        identity.begin_replay(Vec::new());
        let error = from_state(invalid, &signed, &mut identity)
            .expect_err("Invalid Counter receipts must reject before hydration");
        assert!(matches!(error.kind, ErrorKind::InvalidRuntime), "{counter}");
        let receipt = identity.finish_replay();
        assert_eq!(receipt.status, IdentityReplayStatus::Matched, "{counter}");
        assert_eq!(receipt.consumed, 0, "{counter}");
    }

    // Raw inverted bounds and a value below them become the same valid hundredth.
    let mut normalized = saved_state();
    normalized["items"][0]["counters"]["fuel"] =
        json!({ "value": 4.999, "min": 5.004, "max": 5.001 });
    identity.begin_replay(vec!["normalized-owner".into(), "normalized-child".into()]);
    let restored = from_state(normalized.clone(), &signed, &mut identity)
        .expect("Counter receipt validation must follow number normalization");
    let receipt = identity.finish_replay();
    assert_eq!(receipt.status, IdentityReplayStatus::Matched);
    assert_eq!(receipt.consumed, 2);
    normalized["entrySeen"] = json!(false);
    normalized["items"][0]["counters"]["fuel"] = json!({ "value": 5.0, "min": 5.0, "max": 5.0 });
    assert_eq!(
        serde_json::to_value(&restored).expect("Normalized receipt serializes"),
        normalized
    );

    // Omission is an open endpoint; explicit null must not erase a saved gameplay limit.
    for endpoint in ["min", "max"] {
        let mut omitted = saved_state();
        omitted["items"][0]["counters"]["fuel"]
            .as_object_mut()
            .unwrap()
            .remove(endpoint);
        let restored = from_state(omitted.clone(), &signed, &mut identity).unwrap();
        assert_eq!(
            serde_json::to_value(&restored).unwrap()["items"][0]["counters"],
            omitted["items"][0]["counters"]
        );
        let mut invalid = saved_state();
        invalid["items"][0]["counters"]["fuel"][endpoint] = Value::Null;
        identity.begin_replay(Vec::new());
        let error = from_state(invalid, &signed, &mut identity).unwrap_err();
        assert!(matches!(error.kind, ErrorKind::InvalidRuntime));
        let receipt = identity.finish_replay();
        assert_eq!(receipt.status, IdentityReplayStatus::Matched);
        assert_eq!(receipt.consumed, 0);

        let mut defaults = config_source();
        defaults["items"]["tool"]["counters"][0]
            .as_object_mut()
            .unwrap()
            .remove(endpoint);
        assert!(GameConfig::from_value(defaults).is_ok());
        let mut invalid = config_source();
        invalid["items"]["tool"]["counters"][0][endpoint] = Value::Null;
        assert!(GameConfig::from_value(invalid).is_err());
    }
}

// Invalid saved receipts must reject after hydration, rather than being silently repaired.
// Unknown definitions instead reject before their own revision draw, preserving TS precedence.
#[test]
fn restore_reports_current_invariants_in_order_and_does_not_allocate_for_missing_definitions() {
    let config =
        GameConfig::from_value(config_source()).expect("Synthetic bootstrap fixture must succeed");
    let mut source = saved_state();
    source["items"][0]["counters"] = json!({ "foreign": { "value": 1, "min": 0 } });
    source["items"][0]["schedule"]["pulse"]["remainingMs"] = json!(501);
    source["currentPlaylistUid"] = json!("missing");
    source["spaceUidByInstance"]["orphan"] = json!("remote");
    source["items"][1]["id"] = json!("owner");
    source["items"][1]["location"]["position"]["x"] = json!(3);
    let mut identity = RuntimeIdentity::new("unused");
    identity.begin_replay(vec!["first".into(), "second".into()]);
    let error =
        from_state(source, &config, &mut identity).expect_err("Synthetic bootstrap must reject");
    assert_eq!(
        identity.finish_replay().status,
        IdentityReplayStatus::Matched
    );
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Expected a typed admission failure")
    };
    let DomainError::RuntimeInvalid { result } = *domain else {
        panic!("Expected runtime invariants")
    };
    assert_eq!(
        result.issues,
        vec![
            RuntimeCheckIssue::CounterState {
                item_id: "owner".into(),
                counter_uid: "foreign".into(),
                reason: CounterStateIssueReason::Unexpected
            },
            RuntimeCheckIssue::CurrentPlaylistMissing {
                playlist_uid: "missing".into()
            },
            RuntimeCheckIssue::Inventory {
                item_id: None,
                space: "orphan".into(),
                path: vec![
                    RuntimeIssuePathPart::Field("spaceUidByInstance".into()),
                    RuntimeIssuePathPart::Field("orphan".into())
                ],
                reason: InventoryIssueReason::MissingOwner
            },
            RuntimeCheckIssue::DuplicateItemId {
                item_id: "owner".into()
            },
            RuntimeCheckIssue::ItemSchedule {
                item_id: "owner".into(),
                reason: ScheduleIssueReason::InvalidPhase
            },
            RuntimeCheckIssue::LocationUnavailable {
                item_id: "owner".into(),
                location: BoardLocation {
                    space: ROOM.into(),
                    position: Position { x: 3, y: 0 }
                }
            },
        ]
    );

    let mut unknown = saved_state();
    unknown["items"][1]["itemUid"] = json!("missing");
    identity.begin_replay(vec!["first".into()]);
    let error =
        from_state(unknown, &config, &mut identity).expect_err("Synthetic bootstrap must reject");
    assert!(
        matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::ItemNotFound { item_id: None, item_uid: Some(uid) } if uid == "missing"))
    );
    assert_eq!(
        identity.finish_replay().status,
        IdentityReplayStatus::Matched
    );

    let missing_home = json!({
        "time":0,"entrySeen":false,"cheats":{"everEnabled":false,"speedUpGameplay":false},
        "currentSpace":REMOTE,"spaceUidByInstance":{REMOTE:"remote"},"items":[],"jobs":[]
    });
    identity.begin_replay(Vec::new());
    let error = from_state(missing_home.clone(), &config, &mut identity)
        .expect_err("Restore must retain the initialized fallback home");
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Expected a typed missing-home failure")
    };
    let DomainError::RuntimeInvalid { result } = *domain else {
        panic!("Expected the final home invariant")
    };
    assert_eq!(
        result.issues,
        vec![RuntimeCheckIssue::Inventory {
            item_id: None,
            space: HOME.into(),
            path: vec![
                RuntimeIssuePathPart::Field("spaceUidByInstance".into()),
                RuntimeIssuePathPart::Field(HOME.into())
            ],
            reason: InventoryIssueReason::UninitializedInstance,
        }]
    );
    assert_eq!(identity.finish_replay().consumed, 0);

    let mut earlier_failure = missing_home;
    earlier_failure["currentPlaylistUid"] = json!("missing");
    let error = from_state(earlier_failure, &config, &mut identity).unwrap_err();
    let ErrorKind::Domain(domain) = error.kind else {
        panic!("Expected ordinary admission before the final home check")
    };
    let DomainError::RuntimeInvalid { result } = *domain else {
        panic!("Expected ordinary Runtime invariants")
    };
    assert_eq!(
        result.issues,
        vec![RuntimeCheckIssue::CurrentPlaylistMissing {
            playlist_uid: "missing".into()
        }]
    );

    // Original JSON record order crosses both Value decoding and hydration. JS
    // orders canonical integer keys first and preserves other keys' insertion;
    // a sorted native map must not reorder the public admission issue sequence.
    let counter_issue = |uid: &str| RuntimeCheckIssue::CounterState {
        item_id: "owner".into(),
        counter_uid: uid.into(),
        reason: CounterStateIssueReason::Unexpected,
    };
    let cases = [
        (
            "/items/0",
            "counters",
            r#"{"z":{"value":1,"min":0},"a":{"value":1,"min":0}}"#,
            ["z", "a"].map(counter_issue).to_vec(),
        ),
        (
            "/items/0",
            "counters",
            r#"{"4294967295":{"value":1,"min":0},"z":{"value":1,"min":0},"01":{"value":1,"min":0},"10":{"value":1,"min":0},"2":{"value":1,"min":0},"0":{"value":1,"min":0},"4294967294":{"value":1,"min":0}}"#,
            ["0", "2", "10", "4294967294", "4294967295", "z", "01"]
                .map(counter_issue)
                .to_vec(),
        ),
        (
            "/items/0",
            "inventories",
            r#"{"remote":"[\"inventory\",\"owner\",\"remote\"]","pocket":"[\"inventory\",\"owner\",\"pocket\"]"}"#,
            ["remote", "pocket"]
                .map(|uid| RuntimeCheckIssue::Inventory {
                    item_id: Some("owner".into()),
                    space: serde_json::to_string(&["inventory", "owner", uid]).unwrap(),
                    path: vec![
                        RuntimeIssuePathPart::Field("items".into()),
                        RuntimeIssuePathPart::Index(0),
                        RuntimeIssuePathPart::Field("inventories".into()),
                        RuntimeIssuePathPart::Field(uid.into()),
                    ],
                    reason: InventoryIssueReason::UninitializedInstance,
                })
                .to_vec(),
        ),
        (
            "",
            "spaceUidByInstance",
            r#"{"[\"global\",\"home\"]":"home","z":"remote","a":"remote"}"#,
            ["z", "a"]
                .map(|space| RuntimeCheckIssue::Inventory {
                    item_id: None,
                    space: space.into(),
                    path: vec![
                        RuntimeIssuePathPart::Field("spaceUidByInstance".into()),
                        RuntimeIssuePathPart::Field(space.into()),
                    ],
                    reason: InventoryIssueReason::MissingOwner,
                })
                .to_vec(),
        ),
        (
            "",
            "atmosphereBySpace",
            r#"{"z":{"atmosphereUid":"warm"},"a":{"atmosphereUid":"warm"}}"#,
            ["z", "a"]
                .map(|space| RuntimeCheckIssue::AtmosphereState {
                    space: space.into(),
                })
                .to_vec(),
        ),
    ];
    for (path, field, raw, expected) in cases {
        let mut saved = json!({
            "time":0,"cheats":{"everEnabled":false,"speedUpGameplay":false},
            "currentSpace":HOME,"spaceUidByInstance":{HOME:"home"},"jobs":[],
            "items":[{"id":"owner","itemUid":"token","location":{"space":HOME,"position":{"x":0,"y":0}}}]
        });
        saved
            .pointer_mut(path)
            .unwrap()
            .as_object_mut()
            .unwrap()
            .insert(field.into(), serde_json::from_str(raw).unwrap());
        identity.begin_replay(vec!["record-hydration".into()]);
        let error = from_state(saved, &config, &mut identity).unwrap_err();
        let ErrorKind::Domain(domain) = error.kind else {
            panic!("Expected record admission issues for {field}")
        };
        let DomainError::RuntimeInvalid { result } = *domain else {
            panic!("Expected RuntimeInvalid for {field}")
        };
        assert_eq!(result.issues, expected, "{field}: {raw}");
        let receipt = identity.finish_replay();
        assert_eq!(receipt.status, IdentityReplayStatus::Matched);
        assert_eq!(receipt.consumed, 1);
    }
}
