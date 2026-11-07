use serakki_engine_experiment::engine_error::ErrorCode;
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine_experiment::game_random::SeededRandom;
use serakki_engine_experiment::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine_experiment::job_completion::{CompletionStatus, attempt_completion};
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::{Value, json};

fn source() -> Value {
    serde_json::from_str(include_str!("job-completion.json")).unwrap()
}

fn fixture(source: Value) -> (GameConfig, Checkpoint) {
    let config = GameConfig::from_value(source["config"].clone()).unwrap();
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone()).unwrap();
    for item in &mut state.items {
        item.revision = format!("revision:{}", item.id);
    }
    (config, Checkpoint { sequence: 0, state })
}

fn charge(state: &CheckpointState) -> i64 {
    state
        .items
        .iter()
        .find(|item| item.id == "owner")
        .unwrap()
        .counters
        .as_ref()
        .unwrap()["charge"]
        .value
        .hundredths()
}

// TS OutcomeSettlement/resolveOutcomeTableFx already prove pinned reference semantics.
// This new Rust boundary must not re-read a changed Counter/time gate or lose zero-work receipts.
#[test]
fn zero_duration_pays_once_and_resolves_all_gates_before_ordered_application() {
    let (config, initial) = fixture(source());
    let mut runtime = Runtime::new(initial, "session").unwrap();
    let mut identity = RuntimeIdentity::new("instant");
    let job = runtime
        .transact(|_, draft, _| start_line(draft, "owner", "instant", &config, &mut identity))
        .unwrap();
    assert_eq!((job.duration_ms, job.remaining_ms), (0, 0));
    assert!(runtime.checkpoint().state.jobs.is_empty());
    assert_eq!(runtime.checkpoint().sequence, 1);
    assert_eq!(charge(&runtime.checkpoint().state), 800);
    assert_eq!(f64::from(runtime.checkpoint().state.time), 100.0);
    assert!(matches!(runtime.events(), [
        GameEvent::JobStarted(start), GameEvent::CounterChanged { .. },
        GameEvent::JobCompleted(completed), GameEvent::CounterChanged { .. },
        GameEvent::CounterChanged { .. }, GameEvent::CounterChanged { .. },
    ] if start.job_id == job.id && completed.job_id == job.id));
    let changes: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| match event {
            GameEvent::CounterChanged {
                previous, state, ..
            } => Some((previous.value.hundredths(), state.value.hundredths())),
            _ => None,
        })
        .collect();
    assert_eq!(changes, [(500, 400), (400, 500), (500, 700), (700, 800)]);
    let draw = runtime
        .transact(|_, _, random| Ok(random.next_u64()))
        .unwrap();
    assert_eq!(draw, SeededRandom::new("session").next_u64());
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

// TS completeJobTransitionFx/CounterInputPayments protect only their own candidate and RNG.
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
        .transact(|_, draft, _| start_line(draft, "owner", "blocked", &config, &mut identity))
        .unwrap();
    let paid = runtime.checkpoint().clone();
    let paid_events = runtime.events().to_vec();
    assert_eq!(paid.state.jobs.as_slice(), std::slice::from_ref(&job));
    assert_eq!(charge(&paid.state), 400);
    assert_eq!(f64::from(paid.state.time), 720.0);
    assert!(output_projection(&paid.state).is_empty());
    assert!(matches!(
        paid_events.as_slice(),
        [GameEvent::JobStarted(_), GameEvent::CounterChanged { .. }]
    ));
    assert_eq!(
        runtime
            .transact(|_, draft, _| attempt_completion(draft, &job.id, &config, &mut identity))
            .unwrap(),
        CompletionStatus::Blocked
    );
    assert_eq!(runtime.checkpoint(), &paid);
    assert_eq!(runtime.events(), paid_events);

    // Another ordinary paid start opens capacity; completion never consumes its original inputs again.
    runtime
        .transact(|_, draft, _| start_line(draft, "sweeper", "clear", &config, &mut identity))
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
            .transact(|_, draft, random| {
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
            .transact(|_, draft, _| attempt_completion(draft, &job.id, &config, &mut identity))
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

// Unsupported execution is not a retryable output block. A zero-start must reject its whole
// parent payment and provisional Job instead of committing a paid Job that can never progress.
#[test]
fn unsupported_output_rejects_the_parent_instead_of_retaining_blocked_work() {
    let mut source = source();
    source["config"]["items"]["forge"]["production"]["lines"][1]["outcome"] = json!({
        "type": "sequence", "outcome": [{ "type": "order", "target": { "type": "self" }, "productionUid": "none" }]
    });
    let (config, initial) = fixture(source);
    let mut runtime = Runtime::new(initial.clone(), "errors").unwrap();
    let mut identity = RuntimeIdentity::new("errors");
    let error = runtime
        .transact(|_, draft, _| start_line(draft, "owner", "instant", &config, &mut identity))
        .unwrap_err();
    assert_eq!(error.code, ErrorCode::UnsupportedOperation);
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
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
    let mut draft = RuntimeDraft {
        state: initial.state,
        facts: Vec::new(),
    };
    let job = start_line(&mut draft, "owner", "blocked", &config, &mut identity).unwrap();
    assert_eq!(draft.state.jobs, [job]);
    assert_eq!(charge(&draft.state), 400);
    assert_eq!(draft.facts.len(), 2);
    assert!(matches!(
        draft.facts.first(),
        Some(EngineFact::JobAdmitted(_))
    ));
}
