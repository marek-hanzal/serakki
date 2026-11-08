use serakki_engine_experiment::counter_state_issue::CounterStateIssueReason;
use serakki_engine_experiment::engine_error::{DomainError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_persistence::Checkpoint;
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_start::start;
use serakki_engine_experiment::inventory_issue::InventoryIssueReason;
use serakki_engine_experiment::item_location::{BoardLocation, BoardScope, Position};
use serakki_engine_experiment::new_game_runtime::from_config;
use serakki_engine_experiment::reaction_state_issue::ReactionStateIssueReason;
use serakki_engine_experiment::restore_state::from_state;
use serakki_engine_experiment::runtime_check_result::{RuntimeCheckIssue, RuntimeIssuePathPart};
use serakki_engine_experiment::runtime_identity::{IdentityReplayStatus, RuntimeIdentity};
use serakki_engine_experiment::schedule_issue::ScheduleIssueReason;
use serakki_engine_experiment::start_spec::StartSpec;
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const REMOTE: &str = r#"["global","remote"]"#;
const ROOM: &str = r#"["inventory","owner","pocket"]"#;

fn config_source() -> Value {
    json!({
        "start": { "time": 720, "currentSpaceUid": "home", "initialSpaceUids": ["remote", "home"] },
        "music": { "playlists": { "quiet": { "tracks": [] } } },
        "atmospheres": [{ "uid": "cold" }, { "uid": "warm" }],
        "items": {
            "tool": {
                "uid": "tool", "counters": [{ "uid": "fuel", "min": 0, "max": 10, "initial": 7 }],
                "interval": [{ "uid": "pulse", "intervalMs": 500 }],
                "reactions": [{ "uid": "wake" }],
                "production": { "lines": [{ "uid": "work", "input": [], "runtimeMs": 900 }] }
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
        "time": 17.1234, "spaceSimulationCursor": 49,
        "cheats": { "enabled": true, "everEnabled": true, "speedUpGameplay": false },
        "currentSpace": HOME, "previousSpace": ROOM, "currentPlaylistUid": "quiet",
        "spaceUidByInstance": { HOME: "home", ROOM: "remote" },
        "atmosphereBySpace": { HOME: { "atmosphereUid": "warm", "transition": {
            "fromAtmosphereUid": "cold", "duration": 0.07501, "elapsed": 0.0375
        }}},
        "items": [
            { "id": "owner", "itemUid": "tool",
              "location": { "scope": "board", "space": HOME, "position": { "x": 0, "y": 0 } },
              "counters": { "fuel": { "value": 2.3 } }, "inventories": { "pocket": ROOM },
              "schedule": { "pulse": { "remainingMs": 17, "pulseSequence": 9 } },
              "reactions": { "wake": { "status": "waiting", "sequence": 3 } },
              "reactionSequence": 5, "interactionSequence": 11 },
            { "id": "child", "itemUid": "token",
              "location": { "scope": "board", "space": ROOM, "position": { "x": 2, "y": 0 } } }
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
    let initial = Checkpoint {
        sequence: 0,
        state: from_config(&start_spec).expect("Synthetic bootstrap fixture must succeed"),
    };
    assert!(initial.state.items.is_empty());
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
}

// TS restore tests cannot prove Rust retains paid work/activation windows without invoking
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
    expected["simpleMode"] = json!(false);
    expected["entrySeen"] = json!(false);
    assert_eq!(
        serde_json::to_value(&state).expect("Synthetic bootstrap fixture must succeed"),
        expected
    );
    assert_eq!(source, saved_state());
}

// Invalid saved receipts must reject after hydration, rather than being silently repaired.
// Unknown definitions instead reject before their own revision draw, preserving TS precedence.
#[test]
fn restore_reports_current_invariants_in_order_and_does_not_allocate_for_missing_definitions() {
    let config =
        GameConfig::from_value(config_source()).expect("Synthetic bootstrap fixture must succeed");
    let mut source = saved_state();
    source["items"][0]["counters"] = json!({ "foreign": { "value": 1 } });
    source["items"][0]["reactions"]["wake"]["sequence"] = json!(0);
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
                counter_uid: "fuel".into(),
                reason: CounterStateIssueReason::Missing
            },
            RuntimeCheckIssue::CounterState {
                item_id: "owner".into(),
                counter_uid: "foreign".into(),
                reason: CounterStateIssueReason::Unexpected
            },
            RuntimeCheckIssue::ReactionState {
                item_id: "owner".into(),
                reaction_uid: "wake".into(),
                reason: ReactionStateIssueReason::Invalid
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
                    scope: BoardScope::Board,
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
}
