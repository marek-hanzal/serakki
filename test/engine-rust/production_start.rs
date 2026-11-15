use serakki_engine::engine_error::{DomainError, EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::game_worker::Engine;
use serakki_engine::input_plan_failure::InputPlanFailure;
use serakki_engine::job::{Job, JobFields};
use serakki_engine::line_inputs::{InputPlan, apply_inputs};
use serakki_engine::line_run_failure::LineRunFailure;
use serakki_engine::outcome_result::OutcomeBlockReason;
use serakki_engine::production_job::start_line;
use serde_json::{Value, json};
use std::rc::Rc;
#[path = "fixture.rs"]
mod fixture;
const HOME: u64 = 1;
const ROOM: u64 = 4;
const NESTED: u64 = 5;
const REMOVED: [u64; 5] = [13, 15, 11, 9, 19];
fn source() -> (GameConfig, Checkpoint) {
    let value: Value = serde_json::from_str(include_str!("production-start.json"))
        .expect("Production fixture Config and checkpoint decode");
    (
        GameConfig::from_value(fixture::core(value["config"].clone()))
            .expect("Production fixture Config and checkpoint decode"),
        serde_json::from_value(value["checkpoint"].clone())
            .expect("Production fixture Config and checkpoint decode"),
    )
}
fn call(engine: &mut Engine, value: Value) -> Value {
    serde_json::to_value(
        engine
            .command(
                &serde_json::to_vec(&value)
                    .expect("Numeric start command returns a serializable Applied result"),
            )
            .expect("Numeric start command returns a serializable Applied result"),
    )
    .expect("Numeric start command returns a serializable Applied result")
}
fn assert_paid_state(before: &CheckpointState, after: &CheckpointState, job: &Job) {
    assert_eq!(job.owner_item_id, 25);
    assert_eq!(job.production_uid, 12);
    assert_eq!((job.duration_ms, job.remaining_ms), (100, 100));
    let mut expected = before.clone();
    Rc::make_mut(&mut expected.items).retain(|item| !REMOVED.contains(&item.id));
    Rc::make_mut(&mut expected.jobs).retain(|job| job.id != 30 && job.id != 31);
    Rc::make_mut(&mut expected.jobs).push(job.clone());
    Rc::make_mut(&mut expected.spaces).retain(|row| row.id != ROOM && row.id != NESTED);
    let atmospheres = Rc::make_mut(
        expected
            .atmosphere_by_space
            .as_mut()
            .expect("Paid fixture retains its sparse Atmosphere map"),
    );
    atmospheres.remove(&ROOM);
    atmospheres.remove(&NESTED);
    expected.current_space = HOME;
    assert_eq!(after, &expected);
}

// Two independent numeric allocators replace identity tapes: both public starts
// must still choose the same sole Action recipe and emit the same paid receipts.
#[test]
fn action_activation_starts_its_single_recipe_through_the_same_paid_boundary() {
    let (config, mut initial) = source();
    initial.state.current_space = HOME;
    let owner = initial
        .state
        .items
        .iter()
        .find(|item| item.id == 17)
        .unwrap();
    let activation = json!({"op":"item.activate","payload":{"origin":{"kind":"board"},"item":{"itemId":owner.id,"itemUid":owner.item_uid,"location":owner.location}}});
    let mut action = Engine::new(initial.clone(), config, false).unwrap();
    let (config, _) = source();
    let mut explicit = Engine::new(initial, config, false).unwrap();
    let action_reply = call(&mut action, activation);
    let explicit_reply = call(
        &mut explicit,
        json!({"op":"production.start","payload":{"origin":{"kind":"tool"},"ownerItemId":17,"productionUid":16}}),
    );
    assert_eq!(action_reply, explicit_reply);
    assert_eq!(action_reply["outcome"]["kind"], "ok");
    assert_eq!(action_reply["outcome"]["result"]["id"], 33);
    assert_eq!(action.checkpoint(), explicit.checkpoint());
    let (config, initial) = source();
    let owner = initial
        .state
        .items
        .iter()
        .find(|item| item.id == 25)
        .unwrap();
    let error = serakki_engine::action_line::read_action(&config, owner).unwrap_err();
    let wire = serde_json::to_value(error).unwrap();
    assert_eq!(wire["domainTag"], "ActionLineUnavailableError");
    assert_eq!(wire["domainData"], json!({}));
}
fn assert_start_events(events: &[GameEvent], job: &Job) {
    assert!(
        matches!(events.first(),Some(GameEvent::JobStarted(event))if event.job_id==job.id&&event.owner_item_id==25&&event.production_uid==12&&event.space==HOME)
    );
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
                assert_eq!(*space, HOME);
                assert_eq!(*owner_item_id, job.owner_item_id);
                Some(*source_item_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(consumed, [13, 15, 11]);
    let removed: Vec<_> = events
        .iter()
        .filter_map(|event| {
            if let GameEvent::ItemRemoved { snapshot } = event {
                assert!(snapshot.revision > 0);
                assert!(snapshot.item_uid > 0);
                Some(snapshot.id)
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
                Some((job.job_id, job.owner_item_id))
            } else {
                None
            }
        })
        .collect();
    assert_eq!(aborted, [(31, 11)]);
    assert!(
        matches!(events.last(),Some(GameEvent::CurrentSpaceChanged{previous_space,current_space,destroyed_space_uid})if *previous_space==NESTED&&*current_space==HOME&&*destroyed_space_uid==Some(9))
    );
}

#[test]
fn rejected_paid_start_restores_the_world_and_receipts_without_recycling_job_identity() {
    let (config, initial) = source();
    let mut runtime = Runtime::new(initial).unwrap();
    let open = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &17, &16, &config, identity)
        })
        .unwrap();
    assert_eq!(open.id, 33);
    assert_eq!((open.duration_ms, open.remaining_ms), (50, 50));
    assert!(matches!(runtime.events(), [GameEvent::JobStarted(_)]));
    let before = runtime.checkpoint().clone();
    let receipt = runtime.events().to_vec();
    let mut rejected_job = None;
    let rejection = EngineError::new(ErrorKind::UnsupportedOperation, "Rejected parent tail");
    let failed:Result<(),EngineError>=runtime.transact(&config,|pinned,draft,_,identity|{
        let job=start_line(draft,&25,&12,&config,identity)?;assert_paid_state(pinned,&draft.state,&job);
        assert!(matches!(draft.facts.first(),Some(EngineFact::JobAdmitted(event))if event.job_id==job.id));
        let consumed:Vec<_>=draft.facts.iter().filter_map(|fact|if let EngineFact::Event(GameEvent::ItemConsumed{source_item_id,..})=fact{Some(*source_item_id)}else{None}).collect();assert_eq!(consumed,[13,15,11]);
        assert_eq!(pinned,&before.state);rejected_job=Some(job);Err(rejection.clone())
    });
    assert_eq!(failed, Err(rejection));
    assert_eq!(runtime.checkpoint().state, before.state);
    assert_eq!(runtime.checkpoint().random, before.random);
    assert_eq!(runtime.checkpoint().sequence, before.sequence);
    assert_eq!(runtime.checkpoint().identity_cursor, 34);
    assert_eq!(runtime.events(), receipt);
    let retry = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &25, &12, &config, identity)
        })
        .unwrap();
    assert_eq!(retry.id, 35);
    assert_ne!(retry.id, rejected_job.unwrap().id);
    assert_eq!(runtime.checkpoint().sequence, before.sequence + 1);
    assert_paid_state(&before.state, &runtime.checkpoint().state, &retry);
    assert_start_events(runtime.events(), &retry);
    // A captured material plan cannot pay a participant that became held. Admission
    // must finish before destructive cleanup, even for the direct prepared-plan owner.
    let (_, checkpoint) = source();
    let mut draft = RuntimeDraft::new(checkpoint.state);
    let index = draft
        .state
        .items
        .iter()
        .position(|item| item.id == 13)
        .unwrap();
    Rc::make_mut(&mut draft.state.items)[index].item_hold_id = Some(33);
    let before = draft.state.clone();
    let error = apply_inputs(
        &mut draft,
        &[InputPlan {
            owner_item_id: 25,
            production_uid: 12,
            input_index: 0,
            item_ids: vec![13],
        }],
        &config,
    )
    .unwrap_err();
    assert!(
        matches!(error.kind,ErrorKind::Domain(domain)if matches!(domain.as_ref(),DomainError::Blocked(OutcomeBlockReason::InputRunPlanInvalid{reason:InputPlanFailure::MaterialStaleOrDuplicated,..})))
    );
    assert_eq!(draft.state, before);
    assert!(draft.facts.is_empty());
}
fn assert_refused(
    config: &GameConfig,
    initial: Checkpoint,
    line: u32,
    expected: DomainError,
    expected_data: Value,
) {
    let mut runtime = Runtime::new(initial.clone())
        .expect("Unavailable start retains a valid predecessor and typed domain refusal");
    let error = runtime
        .transact(config, |_, draft, _, identity| {
            start_line(draft, &25, &line, config, identity)
        })
        .expect_err("Unavailable start retains a valid predecessor and typed domain refusal");
    assert_eq!(error.kind, ErrorKind::Domain(Box::new(expected)));
    assert_eq!(
        serde_json::to_value(error)
            .expect("Unavailable start retains a valid predecessor and typed domain refusal")["domainData"],
        expected_data
    );
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
}
#[test]
fn unavailable_starts_preserve_materials_and_work() {
    let (config, initial) = source();
    assert_refused(
        &config,
        initial.clone(),
        13,
        DomainError::LineRunUnavailable {
            owner_item_id: 25,
            production_uid: 13,
            reason: LineRunFailure::InputUnavailable { input_index: 0 },
        },
        json!({"ownerItemId":25,"productionUid":13,"reason":"input-unavailable","inputIndex":0}),
    );
    let mut busy = initial.clone();
    busy.identity_cursor = 33;
    Rc::make_mut(&mut busy.state.jobs).push(Job::from(JobFields {
        id: 33,
        owner_item_id: 25,
        production_uid: 12,
        duration_ms: 100,
        remaining_ms: 100,
    }));
    assert_refused(
        &config,
        busy,
        12,
        DomainError::Blocked(OutcomeBlockReason::JobOwnerBusy {
            owner_item_id: 25,
            job_ids: vec![33],
        }),
        json!({"ownerItemId":25,"jobIds":[33]}),
    );
    let mut short = initial;
    Rc::make_mut(&mut short.state.items).retain(|item| item.id != 13);
    assert_refused(
        &config,
        short,
        12,
        DomainError::LineRunUnavailable {
            owner_item_id: 25,
            production_uid: 12,
            reason: LineRunFailure::InputUnavailable { input_index: 2 },
        },
        json!({"ownerItemId":25,"productionUid":12,"reason":"input-unavailable","inputIndex":2}),
    );
}
