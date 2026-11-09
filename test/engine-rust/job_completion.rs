use std::rc::Rc;

use serakki_engine_experiment::cancel_job::{Cancellation, cancel};
use serakki_engine_experiment::condition_failure::ConditionFailure;
use serakki_engine_experiment::engine_error::{DomainError, ErrorKind};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine_experiment::game_random::SeededRandom;
use serakki_engine_experiment::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine_experiment::game_tick::replay;
use serakki_engine_experiment::job_completion::{CompletionStatus, attempt_completion};
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

fn source() -> Value {
    serde_json::from_str(include_str!("job-completion.json"))
        .expect("Synthetic completion fixture is JSON")
}

fn fixture(source: Value) -> (GameConfig, Checkpoint) {
    let config =
        GameConfig::from_value(source["config"].clone()).expect("Synthetic Config is admitted");
    let mut state: CheckpointState =
        serde_json::from_value(source["state"].clone()).expect("Synthetic State is admitted");
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
    (config, Checkpoint { sequence: 0, state })
}

fn charge(state: &CheckpointState) -> i64 {
    state
        .items
        .iter()
        .find(|item| item.id == "owner")
        .expect("Synthetic producer remains live")
        .counters
        .as_ref()
        .expect("Synthetic producer owns charge")["charge"]
        .value
        .hundredths()
}

// TS OutcomeSettlement/resolveOutcomeTableFx already prove pinned reference semantics.
// This new Rust boundary must not re-read a changed Counter/time gate or lose zero-work receipts.
#[test]
fn zero_duration_waits_for_tick_and_resolves_all_gates_before_ordered_application() {
    let mut source = source();
    source["config"]["items"]["forge"]["conditions"][2]["root"]["max"] = json!(721);
    let (config, initial) = fixture(source);
    let mut runtime = Runtime::new(initial.clone(), "session").unwrap();
    let mut identity = RuntimeIdentity::new("instant");
    let job = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "owner", "instant", &config, &mut identity)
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
    assert!(matches!(runtime.events(), [
        GameEvent::JobStarted(start),
    ] if start.job_id == job.id));
    runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 100, &config, &mut identity)
        })
        .unwrap();
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert_eq!(runtime.checkpoint().sequence, 2);
    assert_eq!(charge(&runtime.checkpoint().state), 900);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 100.0);
    assert!(matches!(runtime.events(), [
        GameEvent::JobCompleted(completed), GameEvent::CounterChanged { .. },
        GameEvent::CounterChanged { .. }, GameEvent::CounterChanged { .. },
    ] if completed.job_id == job.id));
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
    let draw = runtime
        .transact(&config, |_, _, random| Ok(random.next_u64()))
        .unwrap();
    assert_eq!(draw, SeededRandom::new("session").next_u64());

    // A paid start remains public when later work settles it within the same parent batch.
    for complete in [false, true] {
        for direct_start in [false, true] {
            let mut batched = Runtime::new(initial.clone(), "session").unwrap();
            let mut identity = RuntimeIdentity::new("batched");
            let job = batched
                .transact_settled(&config, |_, draft, _| {
                    let job = start_line(draft, "owner", "instant", &config, &mut identity)?;
                    if direct_start {
                        let EngineFact::JobAdmitted(start) = &draft.facts[0] else {
                            panic!("The synthetic start has one admission receipt");
                        };
                        draft.facts[0] = EngineFact::Event(GameEvent::JobStarted(start.clone()));
                    }
                    if complete {
                        replay(draft, 100, &config, &mut identity)?;
                    } else {
                        assert!(matches!(
                            cancel(draft, "owner", &job.id)?,
                            Cancellation::Cancelled
                        ));
                    }
                    Ok(job)
                })
                .unwrap();
            assert!(batched.checkpoint().state.jobs.is_empty());
            assert!(
                matches!(batched.events().first(), Some(GameEvent::JobStarted(start))
                if start.job_id == job.id)
            );
            if complete {
                assert!(matches!(batched.events(), [
                    GameEvent::JobStarted(_), GameEvent::JobCompleted(settled),
                    GameEvent::CounterChanged { .. }, GameEvent::CounterChanged { .. },
                    GameEvent::CounterChanged { .. },
                ] if settled.job_id == job.id));
            } else {
                assert!(matches!(batched.events(), [
                    GameEvent::JobStarted(_), GameEvent::JobAborted { job: settled, reason },
                ] if settled.job_id == job.id && reason == "player-cancelled"));
            }
        }
    }
}

fn output_projection(state: &CheckpointState) -> Vec<(String, u64, u64)> {
    state
        .items
        .iter()
        .filter(|item| item.item_uid == "bar" || item.item_uid == "gear")
        .map(|item| {
            (
                item.item_uid.clone(),
                item.location.position.x,
                item.location.position.y,
            )
        })
        .collect()
}

// TS completeJobTransitionFx protects only its own candidate and RNG.
// Rust must discard a partially spawned tail and reproduce choices after blocked retry/restore.
#[test]
fn blocked_ready_output_discards_every_partial_effect_and_retries_without_payment() {
    let mut source = source();
    let sets = source["config"]["items"]["forge"]["production"]["lines"][0]["outcome"]["sets"]
        .as_array_mut()
        .unwrap();
    let leaves = sets[1]["outcome"].clone();
    let mut alternative = json!({
        "type": "roll", "available": "paid", "weight": 1,
        "roll": [{ "chance": 0, "outcome": [{ "type": "counter", "counterUid": "charge", "delta": -10 }] },
            { "chance": 1, "outcome": leaves },
            { "chance": 0.5, "outcome": [{ "type": "counter", "counterUid": "charge", "delta": -1 }] }]
    });
    sets[1] = alternative.clone();
    alternative["roll"][1]["outcome"][2]["itemUid"] = json!("gear");
    alternative["roll"][1]["outcome"][3]["itemUid"] = json!("bar");
    sets.push(alternative);
    let (config, initial) = fixture(source);
    let mut runtime = Runtime::new(initial, "session").unwrap();
    let mut identity = RuntimeIdentity::new("blocked");
    let job = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "owner", "blocked", &config, &mut identity)
        })
        .unwrap();
    let paid = runtime.checkpoint().clone();
    let paid_events = runtime.events().to_vec();
    assert_eq!(paid.state.jobs.as_slice(), std::slice::from_ref(&job));
    assert_eq!(charge(&paid.state), 500);
    assert_eq!(f64::from(paid.state.time), 720.0);
    assert!(output_projection(&paid.state).is_empty());
    assert!(matches!(paid_events.as_slice(), [GameEvent::JobStarted(_)]));
    assert!(matches!(
        runtime
            .transact(&config, |_, draft, _| attempt_completion(
                draft,
                &job.id,
                &config,
                &mut identity
            ))
            .unwrap(),
        CompletionStatus::PaidReady { .. }
    ));
    assert_eq!(runtime.checkpoint(), &paid);
    assert_eq!(runtime.events(), paid_events);

    // Another ordinary paid start opens capacity; completion never consumes its original inputs again.
    runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "sweeper", "clear", &config, &mut identity)
        })
        .unwrap();
    let free = runtime.checkpoint().clone();
    let restored_state: CheckpointState =
        serde_json::from_value(serde_json::to_value(&free.state).unwrap()).unwrap();
    let mut restored = Runtime::new(
        Checkpoint {
            sequence: free.sequence,
            state: restored_state,
        },
        "different-session",
    )
    .unwrap();
    let mut restored_identity = RuntimeIdentity::new("restored");
    assert_eq!(
        restored
            .transact(&config, |_, draft, random| {
                for _ in 0..17 {
                    random.next_u64();
                }
                attempt_completion(draft, &job.id, &config, &mut restored_identity)
            })
            .unwrap(),
        CompletionStatus::Completed
    );
    assert_eq!(
        runtime
            .transact(&config, |_, draft, _| attempt_completion(
                draft,
                &job.id,
                &config,
                &mut identity
            ))
            .unwrap(),
        CompletionStatus::Completed
    );
    assert_eq!(
        output_projection(&runtime.checkpoint().state),
        output_projection(&restored.checkpoint().state)
    );
    assert_eq!(
        charge(&runtime.checkpoint().state),
        charge(&restored.checkpoint().state)
    );
    assert!((900..=1000).contains(&charge(&runtime.checkpoint().state)));
    assert_eq!(f64::from(runtime.checkpoint().state.time), 900.0);
    assert_eq!(output_projection(&runtime.checkpoint().state).len(), 2);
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
        .filter(|item| item.item_uid == "bar")
        .collect();
    assert_eq!(bars.len(), 1);
    for item in bars {
        assert_eq!(
            item.counters.as_ref().unwrap()["quality"]
                .value
                .hundredths(),
            25
        );
    }
    assert!(
        matches!(runtime.events().first(), Some(GameEvent::JobCompleted(completed)) if completed.job_id == job.id)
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

// Invalid output configuration is discovered at completion. It must reject the whole Tick
// without reversing an earlier accepted payment or disguising the error as an output block.
#[test]
fn invalid_output_condition_rejects_the_tick_and_preserves_the_prior_paid_job() {
    let mut source = source();
    source["config"]["items"]["forge"]["conditions"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "uid":"invalid-output","title":"Invalid output",
            "root":{"type":"counter","counterUid":"missing","min":1}
        }));
    source["config"]["items"]["forge"]["production"]["lines"][1]["outcome"] = json!({
        "type": "sequence", "outcome": [{ "type": "counter", "counterUid":"charge", "delta":1,"available":"invalid-output" }]
    });
    let (config, initial) = fixture(source);
    let mut runtime = Runtime::new(initial.clone(), "errors").unwrap();
    let mut identity = RuntimeIdentity::new("errors");
    let job = runtime
        .transact(&config, |_, draft, _| {
            start_line(draft, "owner", "instant", &config, &mut identity)
        })
        .unwrap();
    let paid = runtime.checkpoint().clone();
    let paid_events = runtime.events().to_vec();
    assert_eq!(paid.state.jobs.as_slice(), std::slice::from_ref(&job));
    assert_eq!(charge(&paid.state), 500);
    let error = runtime
        .transact_settled(&config, |_, draft, _| {
            replay(draft, 100, &config, &mut identity)
        })
        .unwrap_err();
    assert!(
        matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
            DomainError::ConditionEvaluation { reason: ConditionFailure::MissingCounter { counter_uid }, .. }
            if counter_uid == "missing"
        ))
    );
    assert_eq!(runtime.checkpoint(), &paid);
    assert_eq!(runtime.events(), paid_events);
}

// TS dies on corrupt canonical paid work. A native recoverable error would allow a caller
// to keep running and misclassify a broken lifecycle as ordinary unavailable output.
#[test]
#[should_panic(expected = "A canonical paid Job must retain its exact live owner")]
fn a_paid_job_without_its_exact_owner_is_a_hard_invariant_failure() {
    let (config, initial) = fixture(source());
    let mut draft = RuntimeDraft::new(initial.state);
    draft.state.jobs = serde_json::from_value(json!([{
        "id":"corrupt","ownerItemId":"retired","productionUid":"instant",
        "durationMs":0,"remainingMs":0
    }]))
    .unwrap();
    attempt_completion(
        &mut draft,
        "corrupt",
        &config,
        &mut RuntimeIdentity::new("corrupt"),
    )
    .unwrap();
}

#[test]
#[should_panic(expected = "A canonical paid Job must retain its authored Production recipe")]
fn a_paid_job_without_its_authored_recipe_is_a_hard_invariant_failure() {
    let (config, initial) = fixture(source());
    let mut draft = RuntimeDraft::new(initial.state);
    draft.state.jobs = serde_json::from_value(json!([{
        "id":"corrupt","ownerItemId":"owner","productionUid":"missing",
        "durationMs":0,"remainingMs":0
    }]))
    .unwrap();
    attempt_completion(
        &mut draft,
        "corrupt",
        &config,
        &mut RuntimeIdentity::new("corrupt"),
    )
    .unwrap();
}

// TS applyItemOutcomeFx.capacity accepts safe quantities above u32::MAX. Rust must not
// narrow that value at deserialization and turn a retryable capacity block into an error.
#[test]
fn valid_large_output_quantity_remains_a_paid_capacity_block() {
    let mut source = source();
    source["config"]["items"]["forge"]["production"]["lines"][0]["outcome"]["sets"][1]["outcome"]
        [2]["quantity"] = json!({ "min": 4_294_967_296_u64, "max": 4_294_967_296_u64 });
    let (config, initial) = fixture(source);
    let mut identity = RuntimeIdentity::new("large-quantity");
    let mut draft = RuntimeDraft::new(initial.state);
    let job = start_line(&mut draft, "owner", "blocked", &config, &mut identity).unwrap();
    assert_eq!(draft.state.jobs.as_slice(), std::slice::from_ref(&job));
    assert_eq!(charge(&draft.state), 500);
    assert_eq!(draft.facts.len(), 1);
    assert!(matches!(
        draft.facts.first(),
        Some(EngineFact::JobAdmitted(_))
    ));
}
