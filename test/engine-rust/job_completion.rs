use serakki_engine::cancel_job::{Cancellation, cancel};
use serakki_engine::condition_failure::ConditionFailure;
use serakki_engine::engine_error::{DomainError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_random::WorldRandom;
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::game_tick::replay;
use serakki_engine::job_completion::{CompletionStatus, attempt_completion};
use serakki_engine::outcome_result::OutcomeBlockReason;
use serakki_engine::production_job::start_line;
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serde_json::{Value, json};
#[path = "fixture.rs"]
mod fixture;
fn source() -> Value {
    serde_json::from_str(include_str!("job-completion.json"))
        .expect("Synthetic completion fixture is valid JSON")
}
fn load(source: Value) -> (GameConfig, Checkpoint) {
    (
        GameConfig::from_value(fixture::core(source["config"].clone()))
            .expect("Completion Config and checkpoint decode"),
        serde_json::from_value(source["checkpoint"].clone())
            .expect("Completion Config and checkpoint decode"),
    )
}
fn charge(state: &CheckpointState) -> i64 {
    state
        .items
        .iter()
        .find(|item| item.id == 2)
        .expect("Paid owner retains its charge Counter")
        .counters
        .as_ref()
        .expect("Paid owner retains its charge Counter")[&1]
        .value
        .hundredths()
}
fn projection(state: &CheckpointState) -> Vec<(u32, u64, u64)> {
    state
        .items
        .iter()
        .filter(|item| item.item_uid == 16 || item.item_uid == 17)
        .map(|item| {
            (
                item.item_uid,
                item.location.position.x,
                item.location.position.y,
            )
        })
        .collect()
}

#[test]
fn zero_duration_waits_for_tick_and_resolves_all_gates_before_ordered_application() {
    let mut data = source();
    data["config"]["items"]["6"]["conditions"][2]["root"]["max"] = json!(721);
    let (config, initial) = load(data);
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    let job = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &2, &11, &config, identity)
        })
        .unwrap();
    assert_eq!((job.duration_ms, job.remaining_ms), (0, 0));
    assert_eq!(
        runtime.checkpoint().state.jobs.as_slice(),
        std::slice::from_ref(&job)
    );
    assert_eq!(runtime.checkpoint().sequence, 1);
    assert_eq!(charge(&runtime.checkpoint().state), 500);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 720.0);
    assert!(matches!(runtime.events(),[GameEvent::JobStarted(start)]if start.job_id==job.id));
    runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 100, &config, identity, random)
        })
        .unwrap();
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert_eq!(runtime.checkpoint().sequence, 2);
    assert_eq!(charge(&runtime.checkpoint().state), 900);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 100.0);
    assert_eq!(runtime.checkpoint().random, [1, 2, 3, 4]);
    assert!(
        matches!(runtime.events(),[GameEvent::JobCompleted(completed),GameEvent::CounterChanged{..},GameEvent::CounterChanged{..},GameEvent::CounterChanged{..}]if completed.job_id==job.id)
    );
    let changes: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::CounterChanged {
                previous, state, ..
            } = event
            {
                Some((previous.value.hundredths(), state.value.hundredths()))
            } else {
                None
            }
        })
        .collect();
    assert_eq!(changes, [(500, 600), (600, 800), (800, 900)]);
    for complete in [false, true] {
        for direct_start in [false, true] {
            let mut batched = Runtime::new(initial.clone()).unwrap();
            let job = batched
                .transact_settled(&config, |_, draft, random, identity| {
                    let job = start_line(draft, &2, &11, &config, identity)?;
                    if direct_start {
                        let EngineFact::JobAdmitted(start) = &draft.facts[0] else {
                            panic!("One start admission fact")
                        };
                        draft.facts[0] = EngineFact::Event(GameEvent::JobStarted(start.clone()));
                    }
                    if complete {
                        replay(draft, 100, &config, identity, random)?;
                    } else {
                        assert!(matches!(
                            cancel(draft, &2, &job.id)?,
                            Cancellation::Cancelled
                        ));
                    }
                    Ok(job)
                })
                .unwrap();
            assert!(batched.checkpoint().state.jobs.is_empty());
            assert!(
                matches!(batched.events().first(),Some(GameEvent::JobStarted(start))if start.job_id==job.id)
            );
            if complete {
                assert!(
                    matches!(batched.events(),[GameEvent::JobStarted(_),GameEvent::JobCompleted(settled),GameEvent::CounterChanged{..},GameEvent::CounterChanged{..},GameEvent::CounterChanged{..}]if settled.job_id==job.id)
                );
            } else {
                assert!(
                    matches!(batched.events(),[GameEvent::JobStarted(_),GameEvent::JobAborted{job:settled,reason}]if settled.job_id==job.id&&reason=="player-cancelled")
                );
            }
        }
    }
}

// A blocked child abandons partial outputs but consumes the accepted outer write's
// random stream and issued IDs. Full resume checkpoints reproduce the later retry.
#[test]
fn blocked_ready_output_discards_every_partial_effect_and_retries_without_payment() {
    let mut data = source();
    let sets = data["config"]["items"]["6"]["production"]["lines"][0]["outcome"]["sets"]
        .as_array_mut()
        .unwrap();
    let leaves = sets[1]["outcome"].clone();
    let mut alternative = json!({"type":"roll","available":7,"weight":1,"roll":[{"chance":0,"outcome":[{"type":"counter","counterUid":1,"delta":-10}]},{"chance":1,"outcome":leaves},{"chance":0.5,"outcome":[{"type":"counter","counterUid":1,"delta":-1}]}]});
    sets[1] = alternative.clone();
    alternative["roll"][1]["outcome"][2]["itemUid"] = json!(17);
    alternative["roll"][1]["outcome"][3]["itemUid"] = json!(16);
    sets.push(alternative);
    let (config, initial) = load(data);
    let mut runtime = Runtime::new(initial).unwrap();
    let job = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &2, &10, &config, identity)
        })
        .unwrap();
    let paid = runtime.checkpoint().clone();
    assert_eq!(charge(&paid.state), 500);
    assert!(projection(&paid.state).is_empty());
    let blocked = runtime
        .transact(&config, |_, draft, random, identity| {
            attempt_completion(draft, &job.id, &config, identity, random)
        })
        .unwrap();
    assert!(matches!(blocked, CompletionStatus::PaidReady { .. }));
    assert_eq!(runtime.checkpoint().state, paid.state);
    assert_eq!(runtime.checkpoint().sequence, paid.sequence + 1);
    assert_ne!(runtime.checkpoint().random, paid.random);
    assert!(runtime.checkpoint().identity_cursor > paid.identity_cursor);
    assert!(runtime.events().is_empty());
    runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &6, &14, &config, identity)
        })
        .unwrap();
    let free = runtime.checkpoint().clone();
    let restored_checkpoint: Checkpoint =
        serde_json::from_value(serde_json::to_value(&free).unwrap()).unwrap();
    let mut restored = Runtime::new(restored_checkpoint).unwrap();
    for world in [&mut restored, &mut runtime] {
        assert_eq!(
            world
                .transact(&config, |_, draft, random, identity| attempt_completion(
                    draft, &job.id, &config, identity, random
                ))
                .unwrap(),
            CompletionStatus::Completed
        );
    }
    assert_eq!(runtime.checkpoint(), restored.checkpoint());
    assert_eq!(runtime.events(), restored.events());
    assert_eq!(charge(&runtime.checkpoint().state), 900);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0);
    assert_eq!(projection(&runtime.checkpoint().state).len(), 2);
    assert!(
        runtime
            .checkpoint()
            .state
            .jobs
            .iter()
            .all(|live| live.id != job.id)
    );
    let bars: Vec<_> = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .filter(|item| item.item_uid == 16)
        .collect();
    assert_eq!(bars.len(), 1);
    assert_eq!(
        bars[0].counters.as_ref().unwrap()[&2].value.hundredths(),
        25
    );
    assert!(
        matches!(runtime.events().first(),Some(GameEvent::JobCompleted(completed))if completed.job_id==job.id)
    );
    assert!(
        !runtime
            .events()
            .iter()
            .any(|event| matches!(event, GameEvent::JobStarted(_)))
    );
    assert_eq!(
        runtime
            .events()
            .iter()
            .filter(|event| matches!(event, GameEvent::ItemSpawned { .. }))
            .count(),
        2
    );
}

#[test]
fn invalid_output_condition_rejects_the_tick_and_preserves_the_prior_paid_job() {
    let mut data = source();
    data["config"]["items"]["6"]["conditions"].as_array_mut().unwrap().push(json!({"uid":100,"title":"Invalid output","root":{"type":"counter","counterUid":999,"min":1}}));
    data["config"]["items"]["6"]["production"]["lines"][1]["outcome"] = json!({"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":1,"available":100}]});
    let (config, initial) = load(data);
    let mut runtime = Runtime::new(initial).unwrap();
    let job = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &2, &11, &config, identity)
        })
        .unwrap();
    let paid = runtime.checkpoint().clone();
    let paid_events = runtime.events().to_vec();
    assert_eq!(paid.state.jobs.as_slice(), std::slice::from_ref(&job));
    assert_eq!(charge(&paid.state), 500);
    let error = runtime
        .transact_settled(&config, |_, draft, random, identity| {
            replay(draft, 100, &config, identity, random)
        })
        .unwrap_err();
    assert!(
        matches!(&error.kind,ErrorKind::Domain(domain)if matches!(domain.as_ref(),DomainError::ConditionEvaluation{reason:ConditionFailure::MissingCounter{counter_uid:999},..}))
    );
    assert_eq!(runtime.checkpoint(), &paid);
    assert_eq!(runtime.events(), paid_events);
}
#[test]
#[should_panic(expected = "A canonical paid Job must retain its exact live owner")]
fn a_paid_job_without_its_exact_owner_is_a_hard_invariant_failure() {
    let (config, initial) = load(source());
    let mut draft = RuntimeDraft::new(initial.state);
    draft.state.jobs = serde_json::from_value(
        json!([{"id":8,"ownerItemId":999,"productionUid":11,"durationMs":0,"remainingMs":0}]),
    )
    .unwrap();
    let mut cursor = 8;
    attempt_completion(
        &mut draft,
        &8,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut WorldRandom::new([1, 2, 3, 4]).unwrap(),
    )
    .unwrap();
}
#[test]
#[should_panic(expected = "A canonical paid Job must retain its authored Production recipe")]
fn a_paid_job_without_its_authored_recipe_is_a_hard_invariant_failure() {
    let (config, initial) = load(source());
    let mut draft = RuntimeDraft::new(initial.state);
    draft.state.jobs = serde_json::from_value(
        json!([{"id":8,"ownerItemId":2,"productionUid":999,"durationMs":0,"remainingMs":0}]),
    )
    .unwrap();
    let mut cursor = 8;
    attempt_completion(
        &mut draft,
        &8,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut WorldRandom::new([1, 2, 3, 4]).unwrap(),
    )
    .unwrap();
}
#[test]
fn valid_large_output_quantity_remains_a_paid_capacity_block() {
    let mut data = source();
    data["config"]["items"]["6"]["production"]["lines"][0]["outcome"]["sets"][1]["outcome"][2]["quantity"] =
        json!({"min":4_294_967_296_u64,"max":4_294_967_296_u64});
    let (config, initial) = load(data);
    let mut runtime = Runtime::new(initial).unwrap();
    let job = runtime
        .transact(&config, |_, draft, _, identity| {
            start_line(draft, &2, &10, &config, identity)
        })
        .unwrap();
    let paid = runtime.checkpoint().clone();
    let completion = runtime
        .transact(&config, |_, draft, random, identity| {
            attempt_completion(draft, &job.id, &config, identity, random)
        })
        .unwrap();
    assert!(
        matches!(completion,CompletionStatus::PaidReady{cause}if matches!(cause.reason,OutcomeBlockReason::PlacementUnavailable{quantity:4_294_967_296,..}))
    );
    assert_eq!(runtime.checkpoint().state, paid.state);
    assert_eq!(runtime.checkpoint().sequence, paid.sequence);
    assert_eq!(runtime.checkpoint().random, paid.random);
    assert_eq!(
        runtime.checkpoint().identity_cursor,
        paid.identity_cursor + 1
    );
    assert!(runtime.events().is_empty());
}
