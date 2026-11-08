use std::collections::HashSet;

use serakki_engine_experiment::counter::CounterNumber;
use serakki_engine_experiment::game_config::GameConfig;
use serakki_engine_experiment::game_event::{EngineFact, GameEvent};
use serakki_engine_experiment::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine_experiment::game_runtime::Runtime;
use serakki_engine_experiment::game_time::GameTime;
use serakki_engine_experiment::job_completion::attempt_completion;
use serakki_engine_experiment::reaction::{ReactionWork, settle};
use serakki_engine_experiment::reaction_state::{ReactionState, ReactionStatus};
use serakki_engine_experiment::runtime_identity::RuntimeIdentity;
use serakki_engine_experiment::runtime_item::RuntimeItem;
use serde_json::Value;

fn fixture(space: &str) -> (GameConfig, Checkpoint) {
    let source: Value = serde_json::from_str(include_str!("reactions.json"))
        .expect("Synthetic Reaction fixture must be valid JSON");
    let config = GameConfig::from_value(source["config"].clone())
        .expect("Synthetic Reaction Config must decode");
    let mut state: CheckpointState = serde_json::from_value(source["state"].clone())
        .expect("Synthetic Reaction State must decode");
    state.current_space = format!(r#"["global","{space}"]"#);
    state
        .items
        .retain(|item| item.location.space == state.current_space);
    state
        .jobs
        .retain(|job| state.items.iter().any(|item| item.id == job.owner_item_id));
    let mut checkpoint = Checkpoint {
        sequence: 12,
        state,
    };
    restore_revisions(&mut checkpoint);
    (config, checkpoint)
}

fn restore_revisions(checkpoint: &mut Checkpoint) {
    for item in &mut checkpoint.state.items {
        item.revision = format!("revision:{}", item.id);
    }
}

fn owner<'a>(state: &'a CheckpointState, id: &str) -> &'a RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Expected Reaction owner must remain alive")
}

fn value(state: &CheckpointState, id: &str, counter: &str) -> i64 {
    owner(state, id)
        .counters
        .as_ref()
        .expect("Synthetic Reaction owner must have Counters")[counter]
        .value
        .hundredths()
}

fn set_counter(checkpoint: &mut Checkpoint, id: &str, counter: &str, value: i64) {
    checkpoint
        .state
        .items
        .iter_mut()
        .find(|item| item.id == id)
        .expect("Synthetic Reaction Counter owner must exist")
        .counters
        .as_mut()
        .expect("Synthetic Reaction owner must have Counters")
        .get_mut(counter)
        .expect("Synthetic Reaction Counter must exist")
        .value = CounterNumber::from_hundredths(value)
        .expect("Synthetic Reaction Counter value must fit the technical bound");
}

fn settle_runtime(
    runtime: &mut Runtime,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> ReactionWork {
    let spaces = HashSet::from([runtime.checkpoint().state.current_space.clone()]);
    runtime
        .transact(config, |_, draft, _| {
            settle(draft, &spaces, config, identity)
        })
        .expect("Synthetic Reaction settlement must succeed")
}

// The TS wave proof cannot establish Rust's frozen trigger, live attempt gate or authored ordering.
#[test]
fn waves_pin_stimuli_then_use_live_availability_in_stable_owner_and_authored_order() {
    let (config, initial) = fixture("wave");
    let mut runtime = Runtime::new(initial, "reaction-seed").unwrap();
    let mut identity = RuntimeIdentity::new("reaction").with_ordering_locale("en-US");
    let work = settle_runtime(&mut runtime, &config, &mut identity);
    assert_eq!(
        work,
        ReactionWork {
            evaluations: 4,
            attempts: 4,
            waves: 2,
            limited: false
        }
    );
    let state = &runtime.checkpoint().state;
    assert_eq!(f64::from(state.time), 20.0);
    assert_eq!(value(state, "a-wave", "hits"), 100);
    let first = owner(state, "a-wave");
    assert_eq!(first.reaction_sequence, Some(3));
    for (uid, sequence) in [("z-clock", 1), ("b-captured", 2), ("a-gated", 3)] {
        assert_eq!(
            first.reactions.as_ref().unwrap()[uid],
            ReactionState {
                status: ReactionStatus::Armed,
                sequence
            }
        );
    }
    assert_eq!(first.revision, "revision:reaction:1");
    assert_eq!(owner(state, "z-wave").revision, "revision:z-wave");
}

// A waiting Rust activation must keep one seed across blocked attempts/hydration; false opens a new ordinal.
#[test]
fn blocked_and_unavailable_windows_retry_the_saved_seed_and_false_rearms_a_new_window() {
    let (config, initial) = fixture("retry");
    let mut identity = RuntimeIdentity::new("reaction").with_ordering_locale("en-US");
    let mut runtime = Runtime::new(initial, "reaction-seed").unwrap();
    let work = settle_runtime(&mut runtime, &config, &mut identity);
    assert_eq!((work.attempts, work.waves), (1, 1));
    let waiting = runtime.checkpoint().clone();
    assert_eq!(
        owner(&waiting.state, "owner").reactions.as_ref().unwrap()["watch"],
        ReactionState {
            status: ReactionStatus::Waiting,
            sequence: 1
        }
    );
    assert_eq!(value(&waiting.state, "owner", "hits"), 0);
    assert!(runtime.events().is_empty());

    let mut cancelled = waiting.clone();
    set_counter(&mut cancelled, "owner", "trigger", 0);
    let mut cancelled = Runtime::new(cancelled, "reaction-seed").unwrap();
    assert_eq!(
        settle_runtime(&mut cancelled, &config, &mut identity).attempts,
        0
    );
    assert_eq!(
        owner(&cancelled.checkpoint().state, "owner")
            .reactions
            .as_ref()
            .unwrap()["watch"],
        ReactionState {
            status: ReactionStatus::Armed,
            sequence: 1
        }
    );
    let mut rearmed = cancelled.checkpoint().clone();
    set_counter(&mut rearmed, "owner", "trigger", 100);
    let mut rearmed = Runtime::new(rearmed, "reaction-seed").unwrap();
    assert_eq!(
        settle_runtime(&mut rearmed, &config, &mut identity).attempts,
        1
    );
    assert_eq!(
        owner(&rearmed.checkpoint().state, "owner")
            .reactions
            .as_ref()
            .unwrap()["watch"],
        ReactionState {
            status: ReactionStatus::Waiting,
            sequence: 2
        }
    );

    let mut allowed = waiting;
    set_counter(&mut allowed, "owner", "allow", 100);
    let mut blocked = Runtime::new(allowed.clone(), "reaction-seed").unwrap();
    for _ in 0..2 {
        assert_eq!(
            settle_runtime(&mut blocked, &config, &mut identity).attempts,
            1
        );
        assert_eq!(blocked.checkpoint(), &allowed);
        assert!(blocked.events().is_empty());
    }
    let saved = serde_json::to_vec(blocked.checkpoint()).unwrap();
    let mut restored: Checkpoint = serde_json::from_slice(&saved).unwrap();
    restore_revisions(&mut restored);
    restored.state.time = GameTime::try_from(123.0).unwrap();
    restored.state.items.retain(|item| item.id != "blocker");
    let mut direct = allowed;
    direct.state.items.retain(|item| item.id != "blocker");
    let mut direct = Runtime::new(direct, "different-world-seed").unwrap();
    let mut restored = Runtime::new(restored, "reaction-seed").unwrap();
    settle_runtime(
        &mut direct,
        &config,
        &mut RuntimeIdentity::new("direct").with_ordering_locale("en-US"),
    );
    let work = settle_runtime(&mut restored, &config, &mut identity);
    assert_eq!((work.attempts, work.waves), (1, 2));
    let state = &restored.checkpoint().state;
    let hits = value(state, "owner", "hits");
    assert!([100, 9900].contains(&hits));
    assert_eq!(hits, value(&direct.checkpoint().state, "owner", "hits"));
    assert_eq!(
        state
            .items
            .iter()
            .filter(|item| item.item_uid == "output")
            .count(),
        2
    );
    assert_eq!(
        owner(state, "owner").reactions.as_ref().unwrap()["watch"],
        ReactionState {
            status: ReactionStatus::Fired,
            sequence: 1
        }
    );
    let before = restored.checkpoint().clone();
    assert_eq!(
        settle_runtime(&mut restored, &config, &mut identity).attempts,
        0
    );
    assert_eq!(restored.checkpoint(), &before);
}

// Rust must exempt the full entry cohort and quarantine only its own phase, preserving earlier Tick work.
#[test]
fn cascade_quarantine_preserves_prior_job_facts_and_faults_innocent_entry_windows() {
    let (config, mut cohort) = fixture("cohort");
    let sample = cohort.state.items[0].clone();
    cohort.state.items = (0..129)
        .map(|index| {
            let mut item = sample.clone();
            item.id = format!("cohort:{index}");
            item.revision = format!("revision:{}", item.id);
            item.location.position.x = index % 16;
            item.location.position.y = index / 16;
            item
        })
        .collect();
    let mut cohort = Runtime::new(cohort, "reaction-seed").unwrap();
    let work = settle_runtime(
        &mut cohort,
        &config,
        &mut RuntimeIdentity::new("cohort").with_ordering_locale("en-US"),
    );
    assert_eq!(
        work,
        ReactionWork {
            evaluations: 129,
            attempts: 129,
            waves: 1,
            limited: false
        }
    );
    for item in &cohort.checkpoint().state.items {
        assert_eq!(
            item.reactions.as_ref().unwrap()["noop"],
            ReactionState {
                status: ReactionStatus::Fired,
                sequence: 1
            }
        );
        assert_eq!(item.revision, format!("revision:{}", item.id));
    }

    let (config, initial) = fixture("cycle");
    let mut runtime = Runtime::new(initial, "reaction-seed").unwrap();
    let mut identity = RuntimeIdentity::new("reaction").with_ordering_locale("en-US");
    let work = runtime.transact(&config, |_, draft, _| {
        attempt_completion(draft, "prior-job", &config, &mut identity)?;
        let prefix = draft.facts.clone();
        let spaces = HashSet::from([draft.state.current_space.clone()]);
        let work = settle(draft, &spaces, &config, &mut identity)?;
        assert_eq!(draft.facts.len(), prefix.len());
        for (actual, expected) in draft.facts.iter().zip(&prefix) {
            assert!(matches!((actual, expected), (EngineFact::Event(actual), EngineFact::Event(expected)) if actual == expected));
        }
        Ok(work)
    }).unwrap();
    assert_eq!(
        work,
        ReactionWork {
            evaluations: 390,
            attempts: 130,
            waves: 130,
            limited: true
        }
    );
    let state = &runtime.checkpoint().state;
    assert!(state.jobs.is_empty());
    assert_eq!(value(state, "a-cycle", "energy"), 0);
    assert_eq!(value(state, "a-cycle", "preserved"), 500);
    let cycle = owner(state, "a-cycle");
    assert_eq!(cycle.reaction_sequence, Some(1));
    assert_eq!(cycle.revision, "revision:reaction:1");
    assert_eq!(
        cycle.reactions.as_ref().unwrap()["up"],
        ReactionState {
            status: ReactionStatus::Faulted,
            sequence: 1
        }
    );
    assert_eq!(
        cycle.reactions.as_ref().unwrap()["down"],
        ReactionState {
            status: ReactionStatus::Armed,
            sequence: 0
        }
    );
    assert_eq!(
        owner(state, "b-innocent").reactions.as_ref().unwrap()["noop"],
        ReactionState {
            status: ReactionStatus::Faulted,
            sequence: 1
        }
    );
    assert_eq!(runtime.events().len(), 2);
    assert!(matches!(runtime.events()[0], GameEvent::JobCompleted(_)));
    let before = runtime.checkpoint().clone();
    assert_eq!(
        settle_runtime(&mut runtime, &config, &mut identity).attempts,
        0
    );
    assert_eq!(runtime.checkpoint(), &before);
    assert_eq!(identity.issue().unwrap(), "reaction:131");
}
