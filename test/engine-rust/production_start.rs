use std::rc::Rc;

use serakki_engine::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::game_worker::{Engine, Outcome};
use serakki_engine::input_plan_failure::InputPlanFailure;
use serakki_engine::job::{Job, JobFields};
use serakki_engine::line_inputs::{InputPlan, apply_inputs};
use serakki_engine::line_run_failure::LineRunFailure;
use serakki_engine::outcome_result::OutcomeBlockReason;
use serakki_engine::production_job::start_line;
use serakki_engine::runtime_identity::{IdentityReplayStatus, RuntimeIdentity};
use serde_json::{Value, json};

const HOME: &str = r#"["global","home"]"#;
const ROOM: &str = r#"["inventory","material:a","room"]"#;
const NESTED: &str = r#"["inventory","interior-owner","room"]"#;
const REMOVED: [&str; 5] = [
    "material:b",
    "material:c",
    "material:a",
    "interior-owner",
    "nested-item",
];

fn fixture() -> (GameConfig, Checkpoint) {
    let source: Value = serde_json::from_str(include_str!("production-start.json"))
        .expect("Synthetic paid-start fixture must be valid JSON");
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Synthetic paid-start Config must decode");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic paid-start State must decode");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (
        config,
        Checkpoint {
            sequence: 12,
            state,
        },
    )
}

// TS tests cannot prove this WASM boundary: issued opaque tokens must bind exact Jobs/revisions,
// while a short or surplus tape must roll back the independent Rust call and stop coverage.
#[test]
fn recorded_identity_tape_is_exact_and_mismatches_abandon_the_whole_call() {
    let operation = r#"{"op":"production.start","payload":{"origin":{"kind":"detail","watchId":7},"ownerItemId":"producer","productionUid":"paid"}}"#;
    let (config, mut initial) = fixture();
    Rc::make_mut(&mut initial.state.items)
        .iter_mut()
        .find(|item| item.id == "peer")
        .unwrap()
        .item_hold_id = Some("existing-lease".into());
    let mut engine = Engine::new(
        initial,
        config,
        "recorded",
        RuntimeIdentity::new("independent"),
        false,
    )
    .unwrap();
    let reply = engine.apply_recorded(operation, vec!["opaque-job".into()]);
    assert_eq!(
        (
            reply.identity_replay.status,
            reply.identity_replay.consumed,
            reply.identity_replay.provided
        ),
        (IdentityReplayStatus::Matched, 1, 1)
    );
    assert!(matches!(reply.applied.outcome, Outcome::Ok { .. }));
    assert!(
        reply
            .applied
            .checkpoint
            .state
            .jobs
            .iter()
            .any(|job| job.id == "job:opaque-job" && job.owner_item_id == "producer")
    );
    assert_eq!(
        reply.runtime_identity.revisions["producer"],
        "revision:producer"
    );
    assert_eq!(reply.runtime_identity.item_holds["peer"], "existing-lease");

    for (tokens, expected_status, consumed, reason) in [
        (vec![], IdentityReplayStatus::Exhausted, 0, "exhausted"),
        (
            vec!["job".into(), "surplus".into()],
            IdentityReplayStatus::Unused,
            1,
            "unused",
        ),
    ] {
        let (config, initial) = fixture();
        let provided = tokens.len();
        let mut engine = Engine::new(
            initial.clone(),
            config,
            "recorded",
            RuntimeIdentity::new("independent"),
            false,
        )
        .unwrap();
        let reply = engine.apply_recorded(operation, tokens);
        assert_eq!(
            (
                reply.identity_replay.status,
                reply.identity_replay.consumed,
                reply.identity_replay.provided
            ),
            (expected_status, consumed, provided)
        );
        assert!(
            matches!(&reply.applied.outcome, Outcome::Error { error } if matches!(&error.kind,
                ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::IdentityReplay { .. })
            ))
        );
        let wire = serde_json::to_value(&reply.applied.outcome).unwrap();
        assert_eq!(
            wire["error"]["domainData"],
            json!({
                "reason": reason, "consumed": consumed, "provided": provided,
            })
        );
        assert_eq!(reply.applied.checkpoint, &initial);
        assert!(reply.applied.events.is_empty());
        let later = engine.apply(r#"{"op":"game.acknowledgeEntry","payload":{}}"#);
        assert!(
            matches!(later.outcome, Outcome::Error { error } if error.kind == ErrorKind::UnsupportedOperation)
        );
        assert_eq!(engine.checkpoint(), &initial);
    }
}

fn assert_paid_state(before: &CheckpointState, after: &CheckpointState, job: &Job) {
    assert_eq!(job.owner_item_id, "producer");
    assert_eq!(job.production_uid, "paid");
    assert_eq!((job.duration_ms, job.remaining_ms), (100, 100));
    let mut expected = before.clone();
    Rc::make_mut(&mut expected.items).retain(|item| !REMOVED.contains(&item.id.as_str()));
    Rc::make_mut(&mut expected.jobs)
        .retain(|job| job.id != "interior-job" && job.id != "material-job");
    Rc::make_mut(&mut expected.jobs).push(job.clone());
    for space in [ROOM, NESTED] {
        Rc::make_mut(&mut expected.space_uid_by_instance).remove(space);
        Rc::make_mut(
            expected
                .atmosphere_by_space
                .as_mut()
                .expect("Synthetic paid-start State must have Atmosphere bindings"),
        )
        .remove(space);
    }
    expected.current_space = HOME.into();
    assert_eq!(after, &expected);
}

// The recorded ABI must bind Action to the sole authored recipe, with the same paid
// State, exact issued identities and event order as an explicit start of that recipe.
#[test]
fn action_activation_starts_its_single_recipe_through_the_same_paid_boundary() {
    let (config, mut initial) = fixture();
    initial.state.current_space = HOME.into();
    let owner = initial
        .state
        .items
        .iter()
        .find(|item| item.id == "minimum-owner")
        .unwrap();
    let activation = json!({"op":"item.activate","payload":{
        "origin":{"kind":"board"},
        "item":{"itemId":owner.id,"itemUid":owner.item_uid,"location":owner.location}
    }})
    .to_string();
    let mut action = Engine::new(
        initial.clone(),
        config,
        "action",
        RuntimeIdentity::new("paid"),
        false,
    )
    .unwrap();
    let (config, _) = fixture();
    let mut explicit = Engine::new(
        initial,
        config,
        "action",
        RuntimeIdentity::new("paid"),
        false,
    )
    .unwrap();
    let identities = vec!["job".into()];
    let action_reply = action.apply_recorded(&activation, identities.clone());
    let explicit_reply = explicit.apply_recorded(
        &json!({"op":"production.start","payload":{
            "origin":{"kind":"detail","watchId":7},
            "ownerItemId":"minimum-owner","productionUid":"open"
        }})
        .to_string(),
        identities,
    );
    assert!(matches!(action_reply.applied.outcome, Outcome::Ok { .. }));
    assert!(matches!(explicit_reply.applied.outcome, Outcome::Ok { .. }));
    assert_eq!(
        action_reply.identity_replay.status,
        IdentityReplayStatus::Matched
    );
    assert_eq!(
        action_reply.applied.checkpoint,
        explicit_reply.applied.checkpoint
    );
    assert_eq!(action_reply.applied.events, explicit_reply.applied.events);
    assert_eq!(
        action_reply.runtime_identity.revisions,
        explicit_reply.runtime_identity.revisions
    );

    // The richer native refusal retains owner/reason internally; TS's Action
    // error is payloadless even when the real owner has ambiguous recipes.
    let (config, initial) = fixture();
    let owner = initial
        .state
        .items
        .iter()
        .find(|item| item.id == "producer")
        .unwrap();
    let error = serakki_engine::action_line::read_action(&config, owner)
        .expect_err("Multiple recipes cannot expose Action");
    let wire = serde_json::to_value(error).unwrap();
    assert_eq!(wire["domainTag"], "ActionLineUnavailableError");
    assert_eq!(wire["domainData"], json!({}));
}

fn assert_start_events(events: &[GameEvent], job: &Job) {
    assert!(matches!(events.first(), Some(GameEvent::JobStarted(event))
        if event.job_id == job.id && event.owner_item_id == "producer"
            && event.production_uid == "paid" && event.space == HOME));
    let consumed: Vec<_> = events
        .iter()
        .filter_map(|event| {
            if let GameEvent::ItemConsumed {
                source_item_id,
                owner_item_id,
                space,
                ..
            } = event
            {
                assert_eq!(space, HOME);
                assert_eq!(owner_item_id, &job.owner_item_id);
                Some(source_item_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(consumed, ["material:b", "material:c", "material:a"]);
    let removed: Vec<_> = events
        .iter()
        .filter_map(|event| {
            if let GameEvent::ItemRemoved { snapshot } = event {
                let id = snapshot["id"]
                    .as_str()
                    .expect("Removed synthetic Item snapshot must retain its exact ID");
                assert_eq!(snapshot["revision"], format!("revision:{id}"));
                assert!(snapshot["item"]["uid"].is_string());
                Some(id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(removed, REMOVED);
    let aborted: Vec<_> = events
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobAborted { job, reason } = event {
                assert_eq!(reason, "owner-removed");
                Some((job.job_id.as_str(), job.owner_item_id.as_str()))
            } else {
                None
            }
        })
        .collect();
    assert_eq!(aborted, [("material-job", "material:a")]);
    assert!(
        matches!(events.last(), Some(GameEvent::CurrentSpaceChanged {
        previous_space, current_space, destroyed_space_uid,
    }) if previous_space == NESTED && current_space == HOME
        && destroyed_space_uid.as_deref() == Some("room"))
    );
}

// TS payment/allocation/Inventory tests cannot prove Rust's unpublished candidate,
// committed receipts or independent identity entropy survive a rejected paid start.
#[test]
fn rejected_paid_start_restores_the_world_and_receipts_without_recycling_job_identity() {
    let (config, initial) = fixture();
    let mut runtime = Runtime::new(initial.clone(), "production-seed").unwrap();
    let mut identity = RuntimeIdentity::new("production");
    let open = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "minimum-owner", "open", &config, &mut identity)
        })
        .unwrap();
    assert_eq!((open.duration_ms, open.remaining_ms), (50, 50));
    let mut expected = initial;
    expected.sequence += 1;
    Rc::make_mut(&mut expected.state.jobs).push(open);
    assert_eq!(runtime.checkpoint(), &expected);
    assert!(matches!(runtime.events(), [GameEvent::JobStarted(_)]));

    // Preserve a nonempty committed receipt, so clearing events on rejection also fails.
    let before = runtime.checkpoint().clone();
    let receipt = runtime.events().to_vec();
    let mut rejected_job = None;
    let rejection = EngineError::new(ErrorKind::UnsupportedOperation, "Rejected parent tail");
    let failed: Result<(), EngineError> = runtime.transact(&config, |pinned, draft, _| {
        let job = start_line(draft, "producer", "paid", &config, &mut identity)?;
        assert_paid_state(pinned, &draft.state, &job);
        assert!(
            matches!(draft.facts.first(), Some(EngineFact::JobAdmitted(event))
            if event.job_id == job.id)
        );
        let consumed: Vec<_> = draft
            .facts
            .iter()
            .filter_map(|fact| {
                if let EngineFact::Event(GameEvent::ItemConsumed { source_item_id, .. }) = fact {
                    Some(source_item_id.as_str())
                } else {
                    None
                }
            })
            .collect();
        assert_eq!(consumed, ["material:b", "material:c", "material:a"]);
        assert_eq!(pinned, &before.state);
        rejected_job = Some(job);
        Err(rejection.clone())
    });
    assert_eq!(failed, Err(rejection));
    assert_eq!(runtime.checkpoint(), &before);
    assert_eq!(runtime.events(), receipt);

    let retry = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "producer", "paid", &config, &mut identity)
        })
        .unwrap();
    assert_ne!(retry.id, rejected_job.unwrap().id);
    assert_eq!(runtime.checkpoint().sequence, before.sequence + 1);
    assert_paid_state(&before.state, &runtime.checkpoint().state, &retry);
    assert_start_events(runtime.events(), &retry);

    // A later free alias cannot make a held first occurrence payable. This must
    // be InputRunPlanInvalid, not a recoverable ItemHeld refusal from destruction.
    let (_, checkpoint) = fixture();
    let mut draft = RuntimeDraft::new(checkpoint.state);
    let index = draft
        .state
        .items
        .iter()
        .position(|item| item.id == "material:b")
        .unwrap();
    let free_alias = draft.state.items[index].clone();
    Rc::make_mut(&mut draft.state.items)[index].item_hold_id = Some("held-first".into());
    Rc::make_mut(&mut draft.state.items).push(free_alias);
    let before = draft.state.clone();
    let error = apply_inputs(
        &mut draft,
        &[InputPlan {
            owner_item_id: "producer".into(),
            production_uid: "paid".into(),
            input_index: 0,
            item_ids: vec!["material:b".into()],
        }],
        &config,
    )
    .unwrap_err();
    assert!(
        matches!(error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
        DomainError::Blocked(OutcomeBlockReason::InputRunPlanInvalid {
            reason:InputPlanFailure::MaterialStaleOrDuplicated, ..
        })))
    );
    assert_eq!(draft.state, before);
    assert!(draft.facts.is_empty());
}

fn assert_refused(
    config: &GameConfig,
    initial: Checkpoint,
    line: &str,
    expected: DomainError,
    expected_data: Value,
) {
    let mut runtime = Runtime::new(initial.clone(), "production-seed")
        .expect("Synthetic refused-start Runtime must initialize");
    let mut identity = RuntimeIdentity::new("production");
    let error = runtime
        .transact(config, |_, draft, _| {
            start_line(draft, "producer", line, config, &mut identity)
        })
        .expect_err("Synthetic unavailable start must be refused");
    assert_eq!(error.kind, ErrorKind::Domain(Box::new(expected)));
    let wire =
        serde_json::to_value(&error).expect("A native refusal must retain its domain payload");
    assert_eq!(wire["domainData"], expected_data);
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
}

// A remote matching Item must not conceal a missing disjoint cohort;
// refusing admission must never consume a partial cohort or create another Job.
#[test]
fn unavailable_starts_preserve_materials_and_work() {
    let (config, initial) = fixture();
    assert_refused(
        &config,
        initial.clone(),
        "poor",
        DomainError::LineRunUnavailable {
            owner_item_id: "producer".into(),
            production_uid: "poor".into(),
            reason: LineRunFailure::InputUnavailable { input_index: 0 },
        },
        json!({ "ownerItemId": "producer", "productionUid": "poor", "reason": "input-unavailable", "inputIndex": 0 }),
    );
    let mut busy = initial.clone();
    Rc::make_mut(&mut busy.state.jobs).push(Job::from(JobFields {
        id: "owner-job".into(),
        owner_item_id: "producer".into(),
        production_uid: "paid".into(),
        duration_ms: 100,
        remaining_ms: 100,
    }));
    assert_refused(
        &config,
        busy,
        "paid",
        DomainError::Blocked(OutcomeBlockReason::JobOwnerBusy {
            owner_item_id: "producer".into(),
            job_ids: vec!["owner-job".into()],
        }),
        json!({ "ownerItemId": "producer", "jobIds": ["owner-job"] }),
    );
    let mut short = initial;
    Rc::make_mut(&mut short.state.items).retain(|item| item.id != "material:b");
    assert_refused(
        &config,
        short,
        "paid",
        DomainError::LineRunUnavailable {
            owner_item_id: "producer".into(),
            production_uid: "paid".into(),
            reason: LineRunFailure::InputUnavailable { input_index: 2 },
        },
        json!({ "ownerItemId": "producer", "productionUid": "paid", "reason": "input-unavailable", "inputIndex": 2 }),
    );
}
