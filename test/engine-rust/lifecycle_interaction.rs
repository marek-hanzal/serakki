use std::rc::Rc;

use serakki_engine::apply_receive::{ApplyReceiveCommand, apply_receive};
use serakki_engine::engine_error::{EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::interaction::{InteractionApply, apply};
use serakki_engine::interaction_failure::{InteractionBranch, InteractionFailure};
use serakki_engine::lifecycle_outcome::{remove_self, replace_self};
use serakki_engine::outcome_result::OutcomeStatus;
use serakki_engine::outcome_result::{OutcomeBlock, OutcomeBlockReason};
use serakki_engine::read_interaction::{InteractionSelection, select};
use serakki_engine::runtime_identity::RuntimeIdentity;
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};

fn source() -> Value {
    serde_json::from_str(include_str!("lifecycle-interaction.json"))
        .expect("Synthetic interaction fixture is JSON")
}

fn fixture(source: Value) -> (GameConfig, Checkpoint) {
    let config =
        GameConfig::from_value(source["config"].clone()).expect("Synthetic Config is admitted");
    let mut state: CheckpointState =
        serde_json::from_value(source["state"].clone()).expect("Synthetic State is admitted");
    revisions(&mut state);
    (config, Checkpoint { sequence: 7, state })
}

fn revisions(state: &mut CheckpointState) {
    for item in Rc::make_mut(&mut state.items) {
        item.revision = format!("revision:{}", item.id);
    }
}

fn owner<'a>(state: &'a CheckpointState, id: &str) -> &'a RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Synthetic participant remains live")
}

fn charge(state: &CheckpointState, id: &str) -> i64 {
    owner(state, id)
        .counters
        .as_ref()
        .expect("Synthetic participant owns charge")["charge"]
        .value
        .hundredths()
}

fn interact(
    draft: &mut RuntimeDraft,
    facts: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> OutcomeStatus {
    let source = owner(&draft.state, "source").clone();
    let target = owner(&draft.state, "target").clone();
    let InteractionSelection::Selected(selected) =
        select(&source, &target, config).expect("Synthetic rules are admitted")
    else {
        panic!("Synthetic participants must select an interaction");
    };
    assert_eq!(selected.rule.uid, "selected");
    apply(
        draft,
        InteractionApply {
            condition_snapshot: facts,
            source: &source,
            target: &target,
            selected: &selected,
        },
        config,
        identity,
    )
    .expect("Synthetic interaction execution has no unexpected error")
}

// Replacing a phase must preserve only explicitly transferred live receipts, with atomic
// rollback and no successor binding leaking into a separate table or ordinary Self leaf.
#[test]
fn explicit_transfer_copies_live_bounds_to_the_exact_newborn_without_rebinding_self() {
    let mut source = source();
    source["config"]["counters"]
        .as_array_mut()
        .unwrap()
        .push(json!({"uid":"absent","title":"Absent"}));
    source["config"]["items"]["target"]["counters"] = json!([
        {"uid":"charge","initial":100,"min":0,"max":100},
        {"uid":"absent","initial":7,"min":0,"max":9}
    ]);
    source["state"]["items"][0]["counters"]["charge"] = json!({"value":10,"min":0,"max":80});
    let (config, initial) = fixture(source.clone());
    let old_self = owner(&initial.state, "source").clone();
    let plan = json!({"type":"sequence","outcome":[
        {"type":"counter-transfer","counterUid":"charge"},
        {"type":"counter","counterUid":"charge","delta":-5},
        {"type":"replace","itemUid":"target"},
        {"type":"replace","itemUid":"source"},
        {"type":"counter-transfer","counterUid":"charge"},
        {"type":"counter-transfer","counterUid":"absent"},
        {"type":"counter","counterUid":"charge","delta":99}
    ]});
    let mut blocked = plan.clone();
    blocked["outcome"].as_array_mut().unwrap().push(json!({
        "type":"item","subject":"item","itemUid":"stock","quantity":{"min":100,"max":100},"placement":"drop"
    }));
    let mut identity = RuntimeIdentity::new("transfer");
    let mut runtime = Runtime::new(initial.clone(), "transfer").unwrap();
    runtime
        .transact(&config, |_, draft, _| {
            serakki_engine::outcome_attempt::attempt(
                draft,
                0,
                &blocked,
                None,
                "transfer",
                &config,
                &mut identity,
            )
        })
        .unwrap();
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
    runtime
        .transact(&config, |_, draft, _| {
            serakki_engine::outcome_attempt::attempt(
                draft,
                0,
                &plan,
                None,
                "transfer",
                &config,
                &mut identity,
            )
        })
        .unwrap();
    let after = runtime.checkpoint().clone();
    let successor = after
        .state
        .items
        .iter()
        .find(|item| item.item_uid == "target" && item.id != "target")
        .unwrap();
    let transferred = &successor.counters.as_ref().unwrap()["charge"];
    assert_eq!(transferred.value.hundredths(), 500);
    assert_eq!(transferred.max.unwrap().hundredths(), 8000);
    assert_eq!(
        successor.counters.as_ref().unwrap()["absent"]
            .value
            .hundredths(),
        700
    );
    assert!(successor.inventories.is_none());
    assert!(successor.interaction_sequence.is_none());
    assert!(
        after
            .state
            .items
            .iter()
            .all(|item| item.id != "source" && item.id != "interior")
    );
    let restored = serakki_engine::restore_state::from_state(
        serde_json::to_value(&after.state).unwrap(),
        &config,
        &mut identity,
    )
    .unwrap();
    assert_eq!(
        restored
            .items
            .iter()
            .find(|item| item.id == successor.id)
            .unwrap()
            .counters,
        successor.counters
    );
    runtime.transact(&config, |_, draft, random| {
        serakki_engine::outcome::apply_outcome_plan(
            draft, &after.state, &old_self,
            &json!({"type":"sequence","outcome":[{"type":"counter-transfer","counterUid":"charge"}]}),
            &config, &mut identity, random
        )
    }).unwrap();
    assert_eq!(runtime.checkpoint(), &after);
    let error = runtime.transact(&config, |_, draft, random| {
        serakki_engine::outcome::apply_outcome_plan(
            draft, &after.state, &old_self,
            &json!({"type":"sequence","outcome":[{"type":"counter-transfer","counterUid":"not-catalogued"}]}),
            &config, &mut identity, random
        )
    }).unwrap_err();
    let wire = serde_json::to_value(error).unwrap();
    assert_eq!(wire["domainTag"], "CounterEvaluationError");
    assert_eq!(
        wire["domainData"],
        json!({"counterUid":"not-catalogued","reason":"missing-counter"})
    );
    assert_eq!(runtime.checkpoint(), &after);

    // CounterTransfer inserts into fresh equipment through the canonical record
    // owner: integer UIDs precede the authored string equipment without revising it.
    for uid in ["z", "10", "2"] {
        source["config"]["counters"]
            .as_array_mut()
            .unwrap()
            .push(json!({"uid":uid,"title":uid}));
        source["state"]["items"][0]["counters"][uid] = json!({"value":1,"min":0});
    }
    let (records, original) = fixture(source);
    let mut record_runtime = Runtime::new(original.clone(), "record-transfer").unwrap();
    identity.begin_replay(vec!["record-successor".into(), "record-revision".into()]);
    record_runtime
        .transact(&records, |_, draft, _| {
            serakki_engine::outcome_attempt::attempt(
                draft,
                0,
                &json!({"type":"sequence","outcome":[
                    {"type":"replace","itemUid":"target"},
                    {"type":"counter-transfer","counterUid":"z"},
                    {"type":"counter-transfer","counterUid":"10"},
                    {"type":"counter-transfer","counterUid":"2"}
                ]}),
                None,
                "record-transfer",
                &records,
                &mut identity,
            )
        })
        .unwrap();
    assert_eq!(identity.finish_replay().consumed, 2);
    let successor = owner(
        &record_runtime.checkpoint().state,
        "runtime:item:record-successor",
    );
    assert_eq!(
        successor
            .counters
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["2", "10", "charge", "absent", "z"]
    );
    assert_eq!(
        owner(&original.state, "source")
            .counters
            .as_ref()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["2", "10", "charge", "z"]
    );
}

// A draft can still contain a claimant that would survive retirement of the first exact ID.
// Blocking at that cell keeps the original owner, its paid Job and the enclosing draft intact.
#[test]
fn leaf_replacement_distinguishes_surviving_claimants_from_retired_id_aliases() {
    let (config, initial) = fixture(source());
    let mut identity = RuntimeIdentity::new("leaf-replacement");
    for claimant_before_owner in [true, false] {
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut claimant = owner(&draft.state, "target").clone();
        claimant.id = "other-claimant".to_owned();
        let items = Rc::make_mut(&mut draft.state.items);
        if claimant_before_owner {
            items.insert(0, claimant);
        } else {
            items.push(claimant);
        }
        let before = draft.state.clone();
        let (status, receipt) =
            replace_self(&mut draft, "target", "target", &config, &mut identity).unwrap();
        assert!(matches!(
            status,
            OutcomeStatus::Blocked(OutcomeBlock {
                reason: OutcomeBlockReason::PlacementUnavailable { .. },
                ..
            })
        ));
        assert!(receipt.is_none());
        assert_eq!(draft.state, before);
        assert!(draft.facts.is_empty());
    }
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let alias = owner(&draft.state, "target").clone();
    Rc::make_mut(&mut draft.state.items).push(alias);
    let (status, receipt) =
        replace_self(&mut draft, "target", "target", &config, &mut identity).unwrap();
    assert!(matches!(status, OutcomeStatus::Accepted));
    assert!(receipt.is_some());
    assert!(draft.state.items.iter().all(|item| item.id != "target"));
    assert_eq!(
        draft
            .facts
            .iter()
            .filter(|fact| matches!(fact, EngineFact::Event(GameEvent::ItemRemoved { .. })))
            .count(),
        1
    );

    let mut removal = RuntimeDraft::new(initial.state.clone());
    let alias = owner(&removal.state, "source").clone();
    Rc::make_mut(&mut removal.state.items).push(alias);
    assert!(matches!(
        remove_self(&mut removal, "source", &config).unwrap(),
        OutcomeStatus::Accepted
    ));
    assert!(removal.state.items.iter().all(|item| item.id != "source"));
}

// TS ReplaceOutcome proves its own identity retirement. Rust must initialize a fresh same-cell
// successor on a full Board, abort root work, silently discard interiors and preserve its peer.
#[test]
fn full_board_replacement_retires_old_self_without_transferring_lifetime_state() {
    let mut source = source();
    source["config"]["spaces"][0]["width"] = json!(2);
    source["state"]["items"]
        .as_array_mut()
        .unwrap()
        .retain(|item| item["id"] != "peer" && item["id"] != "stock");
    source["state"]["jobs"].as_array_mut().unwrap().push(json!({
        "id":"source-job","ownerItemId":"source","productionUid":"source-idle","durationMs":1000,"remainingMs":600
    }));
    let (config, initial) = fixture(source);
    let portable = serde_json::to_value(&initial).unwrap();
    assert!(portable["state"]["items"][0].get("itemHoldId").is_none());
    let mut runtime = Runtime::new(initial.clone(), "replacement").unwrap();
    let mut identity = RuntimeIdentity::new("replacement");
    let rejected = runtime.transact(&config, |_, draft, _| {
        assert!(matches!(
            replace_self(draft, "source", "source", &config, &mut identity)?.0,
            OutcomeStatus::Accepted
        ));
        Err::<(), _>(EngineError::new(
            ErrorKind::UnsupportedOperation,
            "late parent refusal",
        ))
    });
    assert!(rejected.is_err());
    assert_eq!(runtime.checkpoint(), &initial);
    assert!(runtime.events().is_empty());
    runtime
        .transact(&config, |_, draft, _| {
            replace_self(draft, "source", "source", &config, &mut identity)
                .map(|(status, _)| status)
        })
        .unwrap();
    let after = &runtime.checkpoint().state;
    assert!(
        after
            .items
            .iter()
            .all(|item| item.id != "source" && item.id != "interior")
    );
    let successor = after
        .items
        .iter()
        .find(|item| item.item_uid == "source")
        .unwrap();
    assert_eq!(successor.id, "runtime:item:replacement:3");
    assert_eq!(successor.location, owner(&initial.state, "source").location);
    assert_eq!(
        successor.counters.as_ref().unwrap()["charge"]
            .value
            .hundredths(),
        400
    );
    assert_eq!(
        successor.schedule.as_ref().unwrap()["phase"].remaining_ms,
        1000
    );
    assert_eq!(
        successor.schedule.as_ref().unwrap()["phase"].pulse_sequence,
        0
    );
    assert!(
        successor.inventories.is_none()
            && successor.interaction_sequence.is_none()
            && successor.item_hold_id.is_none()
    );
    assert_eq!(
        after.items.iter().find(|item| item.id == "target"),
        initial.state.items.iter().find(|item| item.id == "target")
    );
    assert_eq!(after.jobs.len(), 1);
    assert_eq!(after.jobs[0].id, "target-job");
    assert_eq!(after.current_space, r#"["global","home"]"#);
    assert!(
        after
            .space_uid_by_instance
            .keys()
            .all(|space| !space.contains("inventory"))
    );
    let aborts: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobAborted { job, .. } = event {
                Some(job.job_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(aborts, ["source-job"]);
    let removed = runtime
        .events()
        .iter()
        .find_map(|event| {
            if let GameEvent::ItemRemoved { snapshot } = event
                && snapshot["id"] == "source"
            {
                Some(snapshot)
            } else {
                None
            }
        })
        .unwrap();
    assert!(removed.get("itemHoldId").is_none());
    assert!(!runtime.events().iter().any(
        |event| matches!(event,GameEvent::ItemDisappeared { item_id,.. } if item_id=="source")
    ));
    let predecessor = runtime.checkpoint().clone();
    runtime
        .transact(&config, |_, draft, _| remove_self(draft, "source", &config))
        .unwrap();
    assert_eq!(
        runtime.checkpoint(),
        &predecessor,
        "Later old Self rebound to the successor"
    );
}

// TS interaction origin/availability tests cannot establish Rust's separate author namespace,
// participant Self or two-branch preparation. Cursor acknowledgement must enter terminal facts.
#[test]
fn branches_pin_author_gates_and_exact_subjects_before_the_first_time_mutation() {
    let mut source = source();
    source["state"]["jobs"].as_array_mut().unwrap().push(json!({
        "id":"source-job","ownerItemId":"source","productionUid":"source-idle","durationMs":1000,"remainingMs":600
    }));
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    draft.state.time = serde_json::from_value(json!(800)).unwrap();
    let mut identity = RuntimeIdentity::new("interaction");
    assert!(matches!(
        interact(&mut draft, &initial.state, &config, &mut identity),
        OutcomeStatus::Accepted
    ));
    assert_eq!(f64::from(draft.state.time), 900.0);
    assert_eq!(
        (
            charge(&draft.state, "source"),
            charge(&draft.state, "target")
        ),
        (300, 500)
    );
    assert_eq!(owner(&draft.state, "source").interaction_sequence, Some(10));
    assert_eq!(owner(&draft.state, "target").interaction_sequence, Some(7));
    assert_eq!(
        draft.state.jobs, initial.state.jobs,
        "Busy Apply preserves both participants' paid work"
    );
    assert!(
        draft.state.jobs.iter().any(|job| job.id == "target-job"),
        "Apply incorrectly required the busy Target to be idle"
    );
    let before = draft.state.clone();
    let facts = draft.facts.len();
    let OutcomeStatus::Blocked(block) =
        interact(&mut draft, &initial.state, &config, &mut identity)
    else {
        panic!("The selected owner branch gate must reject");
    };
    assert!(matches!(&block.reason,
        OutcomeBlockReason::InteractionUnavailable { interaction_uid, reason: InteractionFailure::AvailabilityUnmet { branch: InteractionBranch::Dragged, condition }, .. }
        if interaction_uid == "selected" && condition.condition_uid == "ready" && condition.rule_index == 0
    ));
    let error = serde_json::to_value(EngineError::from(block)).expect("Typed refusal serializes");
    assert_eq!(error["domainTag"], "InteractionUnavailableError");
    assert_eq!(
        error["domainData"],
        json!({
            "interactionUid": "selected", "branch": "dragged", "detail": {
                "reason": "availability-unmet", "condition": {
                    "active": false, "conditionUid": "ready", "ruleIndex": 0
                }
            }
        })
    );
    assert_eq!(draft.state, before);
    assert_eq!(
        draft.facts.len(),
        facts,
        "A rejected Apply fell through to Receive"
    );
    remove_self(&mut draft, "source", &config).unwrap();
    assert!(
        !draft
            .state
            .jobs
            .iter()
            .any(|job| job.owner_item_id == "source")
    );
    assert!(draft.facts.iter().any(|fact| matches!(fact,
        EngineFact::Event(GameEvent::JobAborted { job, reason })
        if job.job_id == "source-job" && reason == "owner-removed"
    )));
    let terminal = draft
        .facts
        .iter()
        .find_map(|fact| {
            if let EngineFact::Event(GameEvent::ItemRemoved { snapshot }) = fact
                && snapshot["id"] == "source"
            {
                Some(snapshot)
            } else {
                None
            }
        })
        .unwrap();
    assert_eq!(terminal["interactionSequence"], json!(10));
    assert_eq!(terminal["counters"]["charge"]["value"].as_f64(), Some(3.0));
    assert_eq!(terminal["revision"], json!("revision:interaction:2"));
}

// A generic block tag cannot prove which authored Rule explains an interaction refusal.
// Both participant gates must preserve the deciding hint/provenance and reject
// before either prepared branch or the interaction acknowledgement reaches the draft.
#[test]
fn unavailable_interactions_retain_nested_negated_and_silent_rule_witnesses() {
    for (on, gate, root, expected) in [
        (
            "apply",
            "dragged",
            json!({
                "type": "group", "uid": "outer", "title": "Outer", "operator": "and", "children": [
                    { "type": "time", "min": 0, "max": 0 },
                    { "type": "group", "uid": "alternatives", "title": "Alternatives", "operator": "or", "children": [
                        { "type": "time", "min": 1, "max": 1 },
                        { "type": "time", "min": 2, "max": 2, "hint": "First relevant alternative." },
                        { "type": "time", "min": 3, "max": 3, "hint": "Later alternative." }
                    ] }
                ]
            }),
            json!({
                "interactionUid": "selected", "reason": "availability-unmet", "branch": "dragged", "conditionUid": "explanation",
                "ruleSetUid": "alternatives", "ruleIndex": 1, "hint": "First relevant alternative."
            }),
        ),
        (
            "apply",
            "target",
            json!({
                "type": "group", "uid": "negated", "title": "Negated", "operator": "or", "not": true, "children": [
                    { "type": "time", "min": 720, "max": 720 },
                    { "type": "time", "min": 0, "max": 0, "hint": "Passing negated Rule is irrelevant." },
                    { "type": "time", "min": 720, "max": 720, "hint": "Negated target blocks." }
                ]
            }),
            json!({
                "interactionUid": "selected", "reason": "availability-unmet", "branch": "target", "conditionUid": "explanation",
                "ruleSetUid": "negated", "ruleIndex": 2, "hint": "Negated target blocks."
            }),
        ),
        (
            "receive",
            "dragged",
            json!({ "type": "time", "min": 0, "max": 0 }),
            json!({
                "interactionUid": "selected", "reason": "availability-unmet", "branch": "dragged", "conditionUid": "explanation", "ruleIndex": 0
            }),
        ),
    ] {
        let mut source = source();
        let owner_uid = if on == "apply" { "source" } else { "target" };
        source["config"]["items"]["source"]
            .as_object_mut()
            .expect("Source definition exists")
            .remove("interactions")
            .expect("Source previously owns Apply rules");
        source["config"]["items"][owner_uid]["conditions"]
            .as_array_mut()
            .expect("Owner Conditions exist")
            .push(json!({
            "uid": "explanation", "title": "Explanation", "root": root
            }));
        let mut rule = json!({
            "uid": "selected", "on": on, "selector": { "type": "any" },
            "dragged": { "type": "sequence", "outcome": [{ "type": "time", "time": 900 }] },
            "receiver": { "type": "sequence", "outcome": [{ "type": "time", "time": 1000 }] }
        });
        match gate {
            "dragged" => rule["dragged"]["available"] = json!("explanation"),
            "target" => rule["receiver"]["available"] = json!("explanation"),
            _ => unreachable!("Scenario declares one exact gate"),
        }
        source["config"]["items"][owner_uid]["interactions"] = json!([rule]);
        let (config, initial) = fixture(source);
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut identity = RuntimeIdentity::new("unavailable");
        identity.begin_replay(Vec::new());
        let OutcomeStatus::Blocked(block) =
            interact(&mut draft, &initial.state, &config, &mut identity)
        else {
            panic!("Authored unavailable interaction must reject");
        };
        let OutcomeBlockReason::InteractionUnavailable {
            interaction_uid,
            reason: InteractionFailure::AvailabilityUnmet { branch, condition },
            ..
        } = &block.reason
        else {
            panic!("The native refusal must retain its deciding Condition");
        };
        assert_eq!(json!(interaction_uid), expected["interactionUid"]);
        assert_eq!(
            *branch,
            if gate == "dragged" {
                InteractionBranch::Dragged
            } else {
                InteractionBranch::Target
            }
        );
        assert_eq!(json!(condition.condition_uid), expected["conditionUid"]);
        assert_eq!(json!(condition.rule_set_uid), expected["ruleSetUid"]);
        assert_eq!(json!(condition.rule_index), expected["ruleIndex"]);
        assert_eq!(json!(condition.hint), expected["hint"]);
        let error =
            serde_json::to_value(EngineError::from(block)).expect("Typed refusal serializes");
        let mut condition = expected.as_object().unwrap().clone();
        condition.remove("interactionUid");
        condition.remove("reason");
        condition.remove("branch");
        condition.insert("active".into(), json!(false));
        assert_eq!(
            error["domainData"],
            json!({
                "interactionUid": "selected", "branch": expected["branch"],
                "detail": { "reason": "availability-unmet", "condition": condition }
            })
        );
        assert_eq!(draft.state, initial.state);
        assert!(draft.facts.is_empty());
        let replay = identity.finish_replay();
        assert_eq!(
            replay.status,
            serakki_engine::runtime_identity::IdentityReplayStatus::Matched
        );
        assert_eq!(replay.consumed, 0);
    }
}

// Receive owns the opposite branch order and cursor, and deliberately admits a busy source.
// The Apply proof cannot establish this separate lifecycle admission policy in the new backend.
#[test]
fn receive_runs_target_first_and_preserves_busy_source_work() {
    let mut source = source();
    source["config"]["items"]["source"]["interactions"] = json!([]);
    source["config"]["items"]["target"]["interactions"][0] = json!({
        "uid":"selected","on":"receive","selector":{"type":"any"},
        "receiver":{"type":"sequence","outcome":[{"type":"counter","counterUid":"charge","delta":1},{"type":"time","time":111}]},
        "dragged":{"type":"sequence","outcome":[{"type":"counter","counterUid":"charge","delta":2},{"type":"time","time":222}]}
    });
    source["state"]["jobs"].as_array_mut().unwrap().push(json!({
        "id":"source-job","ownerItemId":"source","productionUid":"source-idle","durationMs":1000,"remainingMs":100
    }));
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let mut identity = RuntimeIdentity::new("receive");
    assert!(matches!(
        interact(&mut draft, &initial.state, &config, &mut identity),
        OutcomeStatus::Accepted
    ));
    assert_eq!(f64::from(draft.state.time), 222.0);
    assert_eq!(owner(&draft.state, "source").interaction_sequence, Some(9));
    assert_eq!(owner(&draft.state, "target").interaction_sequence, Some(8));
    assert_eq!(draft.state.jobs, initial.state.jobs);
    let changed: Vec<_> = draft
        .facts
        .iter()
        .filter_map(|fact| {
            if let EngineFact::Event(GameEvent::CounterChanged { item_id, .. }) = fact {
                Some(item_id.as_str())
            } else {
                None
            }
        })
        .collect();
    assert_eq!(changed, ["target", "source"]);

    // Direct core admission has typed empty-payload errors, before any causal draw.
    let mut failures = Vec::new();
    for (source_id, target_id, source_revision, target_revision) in [
        ("missing", "missing", "stale", "stale"),
        ("source", "peer", "revision:source", "revision:peer"),
        ("source", "target", "stale", "revision:target"),
        ("source", "target", "revision:source", "stale"),
    ] {
        let mut direct = RuntimeDraft::new(initial.state.clone());
        let command: ApplyReceiveCommand = serde_json::from_value(json!({
            "sourceItemId":source_id,"sourceRevision":source_revision,
            "targetItemId":target_id,"targetRevision":target_revision
        }))
        .unwrap();
        identity.begin_replay(Vec::new());
        let error = apply_receive(
            &mut direct,
            &initial.state,
            &command,
            &config,
            &mut identity,
        )
        .err()
        .expect("The direct interaction must reject");
        let error = serde_json::to_value(error).unwrap();
        failures.push(json!({"tag":error["domainTag"],"data":error["domainData"]}));
        assert_eq!(direct.state, initial.state);
        assert!(direct.facts.is_empty());
        assert_eq!(identity.finish_replay().consumed, 0);
    }
    assert_eq!(
        failures,
        [
            json!({"tag":"InteractionSameItemError","data":{}}),
            json!({"tag":"InteractionRuleNotFoundError","data":{}}),
            json!({"tag":"RevisionConflictError","data":{"entityId":"source"}}),
            json!({"tag":"RevisionConflictError","data":{"entityId":"target"}}),
        ]
    );

    // The direct operation accepts distinct Spaces; each branch keeps its own origin.
    let mut direct = RuntimeDraft::new(initial.state.clone());
    let remote = r#"["global","room"]"#;
    Rc::make_mut(&mut direct.state.space_uid_by_instance).insert(remote.into(), "room".into());
    Rc::make_mut(&mut direct.state.items)
        .iter_mut()
        .find(|item| item.id == "target")
        .unwrap()
        .location = serakki_engine::item_location::BoardLocation {
        space: remote.into(),
        position: serakki_engine::item_location::Position { x: 0, y: 0 },
    };
    let snapshot = direct.state.clone();
    serakki_engine::runtime_admission::assert_valid(&snapshot, &config).unwrap();
    let command: ApplyReceiveCommand = serde_json::from_value(json!({
        "sourceItemId":"source","sourceRevision":"revision:source",
        "targetItemId":"target","targetRevision":"revision:target"
    }))
    .unwrap();
    identity.begin_replay(
        ["cursor", "target-change", "source-change"]
            .map(str::to_owned)
            .to_vec(),
    );
    let result = apply_receive(&mut direct, &snapshot, &command, &config, &mut identity).unwrap();
    assert_eq!(result.target_before.location.space, remote);
    assert_eq!(
        (
            charge(&direct.state, "source"),
            charge(&direct.state, "target")
        ),
        (600, 300)
    );
    assert_eq!(direct.state.jobs, snapshot.jobs);
    assert!(matches!(
        direct.facts.first(),
        Some(EngineFact::Event(GameEvent::ItemInteracted { .. }))
    ));
    assert_eq!(identity.finish_replay().consumed, 3);
    serakki_engine::runtime_admission::assert_valid(&direct.state, &config).unwrap();
}

// A later output block must roll back the first branch and binding cursor. Its unchanged
// retry/restore must keep the selected gameplay result while fresh identity entropy advances.
#[test]
fn blocked_counter_branch_retries_the_same_stream_after_capacity_release_and_restore() {
    let mut source = source();
    source["config"]["items"]["source"]["interactions"][0]["dragged"] = json!({
        "type":"roll-set","sets":[{"type":"sequence","weight":1,"outcome":[{"type":"counter","counterUid":"charge","delta":1}]},
            {"type":"sequence","weight":1,"outcome":[{"type":"counter","counterUid":"charge","delta":3}]}]
    });
    source["config"]["items"]["source"]["interactions"][0]["receiver"] = json!({
        "type":"sequence","outcome":[{"type":"item","subject":"item","placement":"drop","itemUid":"bar","quantity":{"min":1,"max":1}}]
    });
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let mut identity = RuntimeIdentity::new("blocked");
    assert!(matches!(
        interact(&mut draft, &initial.state, &config, &mut identity),
        OutcomeStatus::Blocked(OutcomeBlock {
            reason: OutcomeBlockReason::PlacementUnavailable {
                quantity: 1,
                remaining_quantity: 1,
                ..
            },
            ..
        })
    ));
    assert_eq!(draft.state, initial.state);
    assert!(draft.facts.is_empty());
    let mut restored: CheckpointState =
        serde_json::from_value(serde_json::to_value(&draft.state).unwrap()).unwrap();
    revisions(&mut restored);
    let mut restored = RuntimeDraft::new(restored);
    let mut restored_identity = RuntimeIdentity::new("restored");
    for (candidate, entropy) in [
        (&mut draft, &mut identity),
        (&mut restored, &mut restored_identity),
    ] {
        remove_self(candidate, "peer", &config).unwrap();
        let facts = candidate.state.clone();
        assert!(matches!(
            interact(candidate, &facts, &config, entropy),
            OutcomeStatus::Accepted
        ));
        assert_eq!(
            owner(&candidate.state, "source").interaction_sequence,
            Some(10)
        );
        assert_eq!(
            candidate
                .state
                .items
                .iter()
                .filter(|item| item.item_uid == "bar")
                .count(),
            1
        );
    }
    assert_eq!(
        charge(&draft.state, "source"),
        charge(&restored.state, "source")
    );
    assert!(matches!(charge(&draft.state, "source"), 500 | 700));
    assert_ne!(
        draft
            .state
            .items
            .iter()
            .find(|item| item.item_uid == "bar")
            .unwrap()
            .id,
        restored
            .state
            .items
            .iter()
            .find(|item| item.item_uid == "bar")
            .unwrap()
            .id
    );
}

// First-branch paid work can consume the later participant. That configured branch must
// reject the interaction, never silently skip its now-retired captured subject.
#[test]
fn a_consumed_later_subject_rolls_back_the_accepted_first_branch() {
    let mut source = source();
    source["state"]["jobs"]
        .as_array_mut()
        .unwrap()
        .retain(|job| job["ownerItemId"] != "target");
    source["config"]["items"]["source"]["interactions"][0]["dragged"] = json!({
        "type":"sequence","outcome":[{"type":"order","target":{"type":"self"},"productionUid":"eat-target"}]
    });
    source["config"]["items"]["source"]["interactions"][0]["receiver"] =
        json!({"type":"sequence","outcome":[]});
    let (config, initial) = fixture(source.clone());
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let mut identity = RuntimeIdentity::new("consumed-subject");
    assert!(matches!(
        interact(&mut draft, &initial.state, &config, &mut identity),
        OutcomeStatus::Blocked(OutcomeBlock {
            reason: OutcomeBlockReason::InteractionUnavailable {
                reason: InteractionFailure::SubjectChanged {
                    branch: InteractionBranch::Target,
                    ..
                },
                ..
            },
            ..
        })
    ));
    assert_eq!(draft.state, initial.state);
    assert!(draft.facts.is_empty());

    // A later matching alias cannot bypass the first live ID's changed definition.
    source["state"]["items"][1]["id"] = json!("runtime:item:target");
    source["state"]["items"]
        .as_array_mut()
        .unwrap()
        .retain(|item| item["id"] != "peer");
    source["config"]["items"]["source"]["interactions"][0]["dragged"]["outcome"].as_array_mut().unwrap().extend([
        json!({"type":"item","subject":"item","itemUid":"stock","placement":"drop","quantity":{"min":1,"max":1}}),
        json!({"type":"item","subject":"item","itemUid":"target","placement":"drop","quantity":{"min":1,"max":1}}),
    ]);
    let (config, initial) = fixture(source);
    serakki_engine::runtime_admission::assert_valid(&initial.state, &config).unwrap();
    let actor = owner(&initial.state, "source");
    let target = owner(&initial.state, "runtime:item:target");
    let InteractionSelection::Selected(selected) = select(actor, target, &config).unwrap() else {
        panic!("Expected the selected Apply rule")
    };
    let mut draft = RuntimeDraft::new(initial.state.clone());
    identity.begin_replay(
        [
            "cursor",
            "paid",
            "target",
            "stock-revision",
            "target",
            "target-revision",
        ]
        .map(str::to_owned)
        .to_vec(),
    );
    let result = apply(
        &mut draft,
        InteractionApply {
            condition_snapshot: &initial.state,
            source: actor,
            target,
            selected: &selected,
        },
        &config,
        &mut identity,
    )
    .unwrap();
    assert!(matches!(
        result,
        OutcomeStatus::Blocked(OutcomeBlock {
            reason: OutcomeBlockReason::InteractionUnavailable {
                reason: InteractionFailure::SubjectChanged {
                    branch: InteractionBranch::Target,
                    ..
                },
                ..
            },
            ..
        })
    ));
    assert_eq!(draft.state, initial.state);
    assert!(draft.facts.is_empty());
    assert_eq!(identity.finish_replay().consumed, 6);
}
