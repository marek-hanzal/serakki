use serakki_engine_experiment::counter::CounterNumber;
use serakki_engine_experiment::engine_error::{EngineError, ErrorCode};
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::job::Job;
use serakki_engine_experiment::production_job::start_line;
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serde_json::Value;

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
    let source: Value = serde_json::from_str(include_str!("production-start.json")).unwrap();
    let config = GameConfig::from_value(source["config"].clone()).unwrap();
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone()).unwrap();
    for item in &mut state.items {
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

fn assert_paid_state(before: &CheckpointState, after: &CheckpointState, job: &Job) {
    assert_eq!(job.owner_item_id, "producer");
    assert_eq!(job.production_uid, "paid");
    assert_eq!((job.duration_ms, job.remaining_ms), (100, 100));
    let mut expected = before.clone();
    expected
        .items
        .retain(|item| !REMOVED.contains(&item.id.as_str()));
    let payer = expected
        .items
        .iter_mut()
        .find(|item| item.id == "producer")
        .unwrap();
    payer
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::from_hundredths(520).unwrap();
    let paid_payer = after
        .items
        .iter()
        .find(|item| item.id == "producer")
        .unwrap();
    assert_ne!(payer.revision, paid_payer.revision);
    payer.revision.clone_from(&paid_payer.revision);
    expected.jobs.retain(|job| job.id != "interior-job");
    expected.jobs.push(job.clone());
    for space in [ROOM, NESTED] {
        expected.space_uid_by_instance.remove(space);
        expected.atmosphere_by_space.as_mut().unwrap().remove(space);
    }
    expected
        .default_production_by_owner_item_id
        .as_mut()
        .unwrap()
        .retain(|id, _| !REMOVED.contains(&id.as_str()));
    expected.current_space = HOME.into();
    assert_eq!(after, &expected);
}

fn assert_start_events(events: &[GameEvent], job: &Job) {
    assert!(matches!(events.first(), Some(GameEvent::JobStarted(event))
        if event.job_id == job.id && event.owner_item_id == "producer"
            && event.production_uid == "paid" && event.space == HOME));
    let payments: Vec<_> = events
        .iter()
        .filter_map(|event| match event {
            GameEvent::CounterChanged {
                item_id,
                counter_uid,
                previous,
                state,
                ..
            } => {
                assert_eq!(
                    (item_id.as_str(), counter_uid.as_str()),
                    ("producer", "charge")
                );
                Some((previous.value.hundredths(), state.value.hundredths()))
            }
            _ => None,
        })
        .collect();
    assert_eq!(payments, [(540, 530), (530, 520)]);
    assert!(matches!(
        events.get(1),
        Some(GameEvent::CounterChanged { .. })
    ));
    assert!(matches!(
        events.get(2),
        Some(GameEvent::CounterChanged { .. })
    ));
    let consumed: Vec<_> = events
        .iter()
        .filter_map(|event| match event {
            GameEvent::ItemConsumed {
                source_item_id,
                space,
                ..
            } => {
                assert_eq!(space, HOME);
                Some(source_item_id.as_str())
            }
            _ => None,
        })
        .collect();
    assert_eq!(consumed, ["material:b", "material:c", "material:a"]);
    let removed: Vec<_> = events
        .iter()
        .filter_map(|event| match event {
            GameEvent::ItemRemoved { snapshot } => {
                let id = snapshot["id"].as_str().unwrap();
                assert_eq!(snapshot["revision"], format!("revision:{id}"));
                assert!(snapshot["item"]["uid"].is_string());
                Some(id)
            }
            _ => None,
        })
        .collect();
    assert_eq!(removed, REMOVED);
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
        .transact(|_, draft, _| {
            start_line(draft, "default-min-owner", "open", &config, &mut identity)
        })
        .unwrap();
    assert_eq!((open.duration_ms, open.remaining_ms), (50, 50));
    let mut expected = initial;
    expected.sequence += 1;
    let payer = expected
        .state
        .items
        .iter_mut()
        .find(|item| item.id == "default-min-owner")
        .unwrap();
    payer
        .counters
        .as_mut()
        .unwrap()
        .get_mut("charge")
        .unwrap()
        .value = CounterNumber::from_hundredths(-100_000_000).unwrap();
    payer.revision = "revision:production:2".into();
    expected.state.jobs.push(open);
    assert_eq!(runtime.checkpoint(), &expected);
    assert!(matches!(
        runtime.events(),
        [GameEvent::JobStarted(_), GameEvent::CounterChanged { .. }]
    ));

    // Preserve a nonempty committed receipt, so clearing events on rejection also fails.
    let before = runtime.checkpoint().clone();
    let receipt = runtime.events().to_vec();
    let mut rejected_job = None;
    let rejection = EngineError::domain("TestRejectedPaidStart", "Rejected parent tail");
    let failed: Result<(), EngineError> = runtime.transact(|pinned, draft, _| {
        let job = start_line(draft, "producer", "paid", &config, &mut identity)?;
        assert_paid_state(pinned, &draft.state, &job);
        assert!(
            matches!(draft.facts.first(), Some(EngineFact::JobAdmitted(event))
            if event.job_id == job.id)
        );
        let consumed: Vec<_> = draft
            .facts
            .iter()
            .filter_map(|fact| match fact {
                EngineFact::Event(GameEvent::ItemConsumed { source_item_id, .. }) => {
                    Some(source_item_id.as_str())
                }
                _ => None,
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
        .transact(|_, draft, _| start_line(draft, "producer", "paid", &config, &mut identity))
        .unwrap();
    assert_ne!(retry.id, rejected_job.unwrap().id);
    assert_eq!(runtime.checkpoint().sequence, before.sequence + 1);
    assert_paid_state(&before.state, &runtime.checkpoint().state, &retry);
    assert_start_events(runtime.events(), &retry);
}

fn assert_refused(
    config: &GameConfig,
    initial: Checkpoint,
    line: &str,
    code: ErrorCode,
    domain: Option<&str>,
) {
    let mut runtime = Runtime::new(initial.clone(), "production-seed").unwrap();
    let mut identity = RuntimeIdentity::new("production");
    let error = runtime
        .transact(|_, draft, _| start_line(draft, "producer", line, config, &mut identity))
        .unwrap_err();
    assert_eq!(error.code, code);
    assert_eq!(error.domain_tag.as_deref(), domain);
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
}

// A busy or remote matching Item must not conceal a missing disjoint cohort;
// refusing admission must never pay a partial Counter budget or create another Job.
#[test]
fn unavailable_and_unsupported_starts_preserve_payment_materials_and_work() {
    let (config, initial) = fixture();
    assert_refused(
        &config,
        initial.clone(),
        "poor",
        ErrorCode::AdmissionRejected,
        Some("LineRunUnavailableError"),
    );
    assert_refused(
        &config,
        initial.clone(),
        "instant",
        ErrorCode::UnsupportedOperation,
        None,
    );
    let mut busy = initial.clone();
    busy.state.jobs.push(Job {
        id: "owner-job".into(),
        owner_item_id: "producer".into(),
        production_uid: "paid".into(),
        duration_ms: 100,
        remaining_ms: 100,
    });
    assert_refused(
        &config,
        busy,
        "paid",
        ErrorCode::AdmissionRejected,
        Some("JobOwnerBusyError"),
    );
    let mut short = initial;
    short.state.items.retain(|item| item.id != "material:b");
    short
        .state
        .default_production_by_owner_item_id
        .as_mut()
        .unwrap()
        .remove("material:b");
    assert_refused(
        &config,
        short,
        "paid",
        ErrorCode::AdmissionRejected,
        Some("LineRunUnavailableError"),
    );
}
