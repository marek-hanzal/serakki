use std::rc::Rc;

use serakki_engine::apply_receive::{ApplyReceiveCommand, apply_receive};
use serakki_engine::engine_error::{EngineError, ErrorKind};
use serakki_engine::game_config::GameConfig;
use serakki_engine::game_event::{EngineFact, GameEvent};
use serakki_engine::game_persistence::{Checkpoint, CheckpointState};
use serakki_engine::game_random::WorldRandom;
use serakki_engine::game_runtime::{Runtime, RuntimeDraft};
use serakki_engine::interaction::{InteractionApply, apply};
use serakki_engine::interaction_failure::{InteractionBranch, InteractionFailure};
use serakki_engine::lifecycle_outcome::{remove_self, replace_self};
use serakki_engine::outcome_program::OutputTable;
use serakki_engine::outcome_result::{OutcomeBlock, OutcomeBlockReason, OutcomeStatus};
use serakki_engine::read_interaction::{InteractionSelection, select};
use serakki_engine::runtime_identity::RuntimeIdAllocator;
use serakki_engine::runtime_item::RuntimeItem;
use serde_json::{Value, json};
#[path = "fixture.rs"]
mod fixture;
fn source() -> Value {
    serde_json::from_str(include_str!("lifecycle-interaction.json"))
        .expect("Synthetic lifecycle fixture is valid JSON")
}
fn fixture(source: Value) -> (GameConfig, Checkpoint) {
    (
        GameConfig::from_value(fixture::core(source["config"].clone()))
            .expect("Lifecycle Config and numeric checkpoint decode"),
        serde_json::from_value(source["checkpoint"].clone())
            .expect("Lifecycle Config and numeric checkpoint decode"),
    )
}
fn owner(state: &CheckpointState, id: u64) -> &RuntimeItem {
    state
        .items
        .iter()
        .find(|item| item.id == id)
        .expect("Expected interaction participant remains live")
}
fn charge(state: &CheckpointState, id: u64) -> i64 {
    owner(state, id)
        .counters
        .as_ref()
        .expect("Interaction participant owns its charge Counter")[&1]
        .value
        .hundredths()
}
fn plan(value: Value) -> OutputTable {
    serde_json::from_value(value).expect("Current lifecycle output plan decodes")
}
fn interact(
    draft: &mut RuntimeDraft,
    facts: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
    random: &mut WorldRandom,
) -> OutcomeStatus {
    let source = owner(&draft.state, 7).clone();
    let target = owner(&draft.state, 11).clone();
    let InteractionSelection::Selected(selected) = select(&source, &target, config)
        .expect("Selected interaction admits both prepared branches")
    else {
        panic!("Expected selected interaction")
    };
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
        random,
    )
    .expect("Selected interaction admits both prepared branches")
}

// Transfer belongs to one replacement table and copies live bounds, without rebinding Self.
#[test]
fn explicit_transfer_copies_live_bounds_to_the_exact_newborn_without_rebinding_self() {
    let mut source = source();
    source["config"]["counters"]
        .as_array_mut()
        .unwrap()
        .push(json!({"uid":100}));
    source["config"]["items"]["14"]["counters"] =
        json!([{"uid":1,"initial":100,"min":0,"max":100},{"uid":100,"initial":7,"min":0,"max":9}]);
    source["checkpoint"]["state"]["items"][0]["counters"]["1"] =
        json!({"value":10,"min":0,"max":80});
    let (config, initial) = fixture(source.clone());
    let old_self = owner(&initial.state, 7).clone();
    let plan_value = json!({"type":"sequence","outcome":[
        {"type":"counter-transfer","counterUid":1},{"type":"counter","counterUid":1,"delta":-5},
        {"type":"replace","itemUid":14},{"type":"replace","itemUid":6},
        {"type":"counter-transfer","counterUid":1},{"type":"counter-transfer","counterUid":100},
        {"type":"counter","counterUid":1,"delta":99}
    ]});
    let mut blocked = plan_value.clone();
    blocked["outcome"].as_array_mut().unwrap().push(json!({"type":"item","subject":"item","itemUid":18,"quantity":{"min":100,"max":100},"placement":"drop"}));
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    runtime
        .transact(&config, |_, draft, random, identity| {
            serakki_engine::outcome_attempt::attempt(
                draft,
                0,
                &plan(blocked),
                None,
                &config,
                identity,
                random,
            )
        })
        .unwrap();
    assert_eq!(runtime.checkpoint().state, initial.state);
    assert_eq!(runtime.checkpoint().random, initial.random);
    assert_eq!(runtime.checkpoint().sequence, initial.sequence);
    assert!(runtime.events().is_empty());
    runtime
        .transact(&config, |_, draft, random, identity| {
            serakki_engine::outcome_attempt::attempt(
                draft,
                0,
                &plan(plan_value),
                None,
                &config,
                identity,
                random,
            )
        })
        .unwrap();
    let after = runtime.checkpoint().clone();
    let successor = after
        .state
        .items
        .iter()
        .find(|item| item.item_uid == 14 && item.id != 11)
        .unwrap();
    let transferred = &successor.counters.as_ref().unwrap()[&1];
    assert_eq!(transferred.value.hundredths(), 500);
    assert_eq!(transferred.max.unwrap().hundredths(), 8000);
    assert_eq!(
        successor.counters.as_ref().unwrap()[&100]
            .value
            .hundredths(),
        700
    );
    assert!(after.state.spaces.iter().all(|row| row.owner_id != 7));
    assert!(
        after
            .state
            .items
            .iter()
            .all(|item| item.id != 7 && item.id != 3)
    );
    let restored: Checkpoint =
        serde_json::from_slice(&serde_json::to_vec(&after).unwrap()).unwrap();
    assert_eq!(restored, after);
    runtime.transact(&config,|_,draft,random,identity|serakki_engine::outcome::apply_outcome_plan(draft,&after.state,&old_self,&plan(json!({"type":"sequence","outcome":[{"type":"counter-transfer","counterUid":1}]})),&config,identity,random)).unwrap();
    assert_eq!(runtime.checkpoint(), &after);
    let error=runtime.transact(&config,|_,draft,random,identity|serakki_engine::outcome::apply_outcome_plan(draft,&after.state,&old_self,&plan(json!({"type":"sequence","outcome":[{"type":"counter-transfer","counterUid":999}]})),&config,identity,random)).unwrap_err();
    let wire = serde_json::to_value(error).unwrap();
    assert_eq!(wire["domainTag"], "CounterEvaluationError");
    assert_eq!(
        wire["domainData"],
        json!({"counterUid":999,"reason":"missing-counter"})
    );
    assert_eq!(runtime.checkpoint(), &after);
    // Numeric record insertion has one canonical order and cannot mutate the captured source.
    for uid in [103, 102, 101] {
        source["config"]["counters"]
            .as_array_mut()
            .unwrap()
            .push(json!({"uid":uid}));
        source["checkpoint"]["state"]["items"][0]["counters"][uid.to_string()] =
            json!({"value":1,"min":0});
    }
    let (records, original) = fixture(source);
    let mut runtime = Runtime::new(original.clone()).unwrap();
    runtime.transact(&records,|_,draft,random,identity|serakki_engine::outcome_attempt::attempt(draft,0,&plan(json!({"type":"sequence","outcome":[{"type":"replace","itemUid":14},{"type":"counter-transfer","counterUid":103},{"type":"counter-transfer","counterUid":102},{"type":"counter-transfer","counterUid":101}]})),None,&records,identity,random)).unwrap();
    let successor = runtime
        .checkpoint()
        .state
        .items
        .iter()
        .find(|item| item.item_uid == 14 && item.id != 11)
        .unwrap();
    assert_eq!(
        successor
            .counters
            .as_ref()
            .unwrap()
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        [1, 100, 101, 102, 103]
    );
    assert_eq!(
        owner(&original.state, 7)
            .counters
            .as_ref()
            .unwrap()
            .keys()
            .copied()
            .collect::<Vec<_>>(),
        [1, 101, 102, 103]
    );
}

// Direct unpublished cleanup must distinguish surviving claimants from exact retired aliases.
#[test]
fn leaf_replacement_distinguishes_surviving_claimants_from_retired_id_aliases() {
    let (config, initial) = fixture(source());
    let mut cursor = 14;
    let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
    for before_owner in [true, false] {
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut claimant = owner(&draft.state, 11).clone();
        claimant.id = 999;
        let items = Rc::make_mut(&mut draft.state.items);
        if before_owner {
            items.insert(0, claimant)
        } else {
            items.push(claimant)
        }
        let before = draft.state.clone();
        let (status, receipt) = replace_self(&mut draft, &11, &14, &config, &mut identity).unwrap();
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
    let alias = owner(&draft.state, 11).clone();
    Rc::make_mut(&mut draft.state.items).push(alias);
    let (status, receipt) = replace_self(&mut draft, &11, &14, &config, &mut identity).unwrap();
    assert!(matches!(status, OutcomeStatus::Accepted));
    assert!(receipt.is_some());
    assert!(draft.state.items.iter().all(|item| item.id != 11));
    assert_eq!(
        draft
            .facts
            .iter()
            .filter(|fact| matches!(fact, EngineFact::Event(GameEvent::ItemRemoved { .. })))
            .count(),
        1
    );
    let mut draft = RuntimeDraft::new(initial.state);
    let alias = owner(&draft.state, 7).clone();
    Rc::make_mut(&mut draft.state.items).push(alias);
    remove_self(&mut draft, &7, &config).unwrap();
    assert!(draft.state.items.iter().all(|item| item.id != 7));
}

// A same-cell successor is fresh on a full Board; root work aborts and interiors retire.
#[test]
fn full_board_replacement_retires_old_self_without_transferring_lifetime_state() {
    let mut source = source();
    source["config"]["spaces"][0]["width"] = json!(2);
    source["checkpoint"]["state"]["items"]
        .as_array_mut()
        .unwrap()
        .retain(|item| item["id"] != 5 && item["id"] != 9);
    source["checkpoint"]["state"]["jobs"]
        .as_array_mut()
        .unwrap()
        .push(
            json!({"id":15,"ownerItemId":7,"productionUid":12,"durationMs":1000,"remainingMs":600}),
        );
    source["checkpoint"]["identityCursor"] = json!(15);
    let (config, initial) = fixture(source);
    let mut runtime = Runtime::new(initial.clone()).unwrap();
    let rejected = runtime.transact(&config, |_, draft, _, identity| {
        assert!(matches!(
            replace_self(draft, &7, &6, &config, identity)?.0,
            OutcomeStatus::Accepted
        ));
        Err::<(), _>(EngineError::new(
            ErrorKind::UnsupportedOperation,
            "late parent refusal",
        ))
    });
    assert!(rejected.is_err());
    assert_eq!(runtime.checkpoint().state, initial.state);
    assert_eq!(runtime.checkpoint().identity_cursor, 17);
    assert!(runtime.events().is_empty());
    runtime
        .transact(&config, |_, draft, _, identity| {
            replace_self(draft, &7, &6, &config, identity).map(|(status, _)| status)
        })
        .unwrap();
    let after = &runtime.checkpoint().state;
    assert!(after.items.iter().all(|item| item.id != 7 && item.id != 3));
    let successor = after.items.iter().find(|item| item.item_uid == 6).unwrap();
    assert_eq!(successor.id, 18);
    assert_eq!(successor.location, owner(&initial.state, 7).location);
    assert_eq!(
        successor.counters.as_ref().unwrap()[&1].value.hundredths(),
        400
    );
    assert_eq!(successor.schedule.as_ref().unwrap()[&10].remaining_ms, 1000);
    assert!(successor.item_hold_id.is_none());
    assert_eq!(
        after.items.iter().find(|item| item.id == 11),
        initial.state.items.iter().find(|item| item.id == 11)
    );
    assert_eq!(after.jobs.len(), 1);
    assert_eq!(after.jobs[0].id, 14);
    assert_eq!(after.current_space, 1);
    assert!(after.spaces.iter().all(|row| row.owner_id == 0));
    let aborts: Vec<_> = runtime
        .events()
        .iter()
        .filter_map(|event| {
            if let GameEvent::JobAborted { job, .. } = event {
                Some(job.job_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(aborts, [15]);
    let removed = runtime
        .events()
        .iter()
        .find_map(|event| {
            if let GameEvent::ItemRemoved { snapshot } = event
                && snapshot.id == 7
            {
                Some(snapshot)
            } else {
                None
            }
        })
        .unwrap();
    assert!(removed.item_hold_id.is_none());
    assert!(
        !runtime
            .events()
            .iter()
            .any(|event| matches!(event, GameEvent::ItemDisappeared { item_id: 7, .. }))
    );
    let predecessor = runtime.checkpoint().clone();
    runtime
        .transact(&config, |_, draft, _, _| remove_self(draft, &7, &config))
        .unwrap();
    assert_eq!(runtime.checkpoint(), &predecessor);
}

// Author gates, facts and participant Self remain pinned before the first branch mutation.
#[test]
fn branches_pin_author_gates_and_exact_subjects_before_the_first_time_mutation() {
    let mut source = source();
    source["checkpoint"]["state"]["jobs"]
        .as_array_mut()
        .unwrap()
        .push(
            json!({"id":15,"ownerItemId":7,"productionUid":12,"durationMs":1000,"remainingMs":600}),
        );
    source["checkpoint"]["identityCursor"] = json!(15);
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    draft.state.time = serde_json::from_value(json!(800)).unwrap();
    let mut cursor = 15;
    let mut identity = RuntimeIdAllocator::new(&mut cursor).unwrap();
    let mut random = WorldRandom::new(initial.random).unwrap();
    assert!(matches!(
        interact(
            &mut draft,
            &initial.state,
            &config,
            &mut identity,
            &mut random
        ),
        OutcomeStatus::Accepted
    ));
    assert_eq!(f64::from(draft.state.time), 900.0);
    assert_eq!(
        (charge(&draft.state, 7), charge(&draft.state, 11)),
        (300, 500)
    );
    assert_eq!(draft.state.jobs, initial.state.jobs);
    let before = draft.state.clone();
    let facts = draft.facts.len();
    let OutcomeStatus::Blocked(block) = interact(
        &mut draft,
        &initial.state,
        &config,
        &mut identity,
        &mut random,
    ) else {
        panic!("Selected gate must reject")
    };
    assert!(
        matches!(&block.reason,OutcomeBlockReason::InteractionUnavailable{interaction_uid:11,reason:InteractionFailure::AvailabilityUnmet{branch:InteractionBranch::Dragged,condition},..}if condition.condition_uid==7&&condition.rule_index==0)
    );
    let wire = serde_json::to_value(EngineError::from(block)).unwrap();
    assert_eq!(wire["domainTag"], "InteractionUnavailableError");
    assert_eq!(
        wire["domainData"],
        json!({"interactionUid":11,"branch":"dragged","detail":{"reason":"availability-unmet","condition":{"active":false,"conditionUid":7,"ruleIndex":0,"hasHint":false}}})
    );
    assert_eq!(draft.state, before);
    assert_eq!(draft.facts.len(), facts);
    remove_self(&mut draft, &7, &config).unwrap();
    assert!(!draft.state.jobs.iter().any(|job| job.owner_item_id == 7));
    assert!(draft.facts.iter().any(|fact|matches!(fact,EngineFact::Event(GameEvent::JobAborted{job,reason})if job.job_id==15&&reason=="owner-removed")));
    let terminal = draft
        .facts
        .iter()
        .find_map(|fact| {
            if let EngineFact::Event(GameEvent::ItemRemoved { snapshot }) = fact
                && snapshot.id == 7
            {
                Some(snapshot)
            } else {
                None
            }
        })
        .unwrap();
    assert_eq!(
        terminal.counters.as_ref().unwrap()[&1].value.hundredths(),
        300
    );
    assert_eq!(terminal.revision, 17);
}

// A typed refusal retains the deciding nested/negated witness without authored text.
#[test]
fn unavailable_interactions_retain_nested_negated_and_silent_rule_witnesses() {
    for (on, gate, root, set, index, has_hint) in [
        (
            "apply",
            "dragged",
            json!({"type":"group","uid":101,"operator":"and","children":[{"type":"time","min":0,"max":0},{"type":"group","uid":102,"operator":"or","children":[{"type":"time","min":1,"max":1},{"type":"time","min":2,"max":2,"hint":"Deciding explanation"},{"type":"time","min":3,"max":3,"hint":"Deciding explanation"}]}]}),
            Some(102),
            1,
            true,
        ),
        (
            "apply",
            "target",
            json!({"type":"group","uid":101,"operator":"or","not":true,"children":[{"type":"time","min":720,"max":720},{"type":"time","min":0,"max":0,"hint":"Deciding explanation"},{"type":"time","min":720,"max":720,"hint":"Deciding explanation"}]}),
            Some(101),
            2,
            true,
        ),
        (
            "receive",
            "dragged",
            json!({"type":"time","min":0,"max":0}),
            None,
            0,
            false,
        ),
    ] {
        let mut source = source();
        let owner_uid = if on == "apply" { "6" } else { "14" };
        source["config"]["items"]["6"]
            .as_object_mut()
            .unwrap()
            .remove("interactions");
        source["config"]["items"][owner_uid]["conditions"]
            .as_array_mut()
            .unwrap()
            .push(json!({"uid":100,"root":root}));
        let mut rule = json!({"uid":103,"on":on,"selector":{"type":"any"},"dragged":{"type":"sequence","outcome":[{"type":"time","time":900}]},"receiver":{"type":"sequence","outcome":[{"type":"time","time":1000}]}});
        rule[if gate == "dragged" {
            "dragged"
        } else {
            "receiver"
        }]["available"] = json!(100);
        source["config"]["items"][owner_uid]["interactions"] = json!([rule]);
        let (config, initial) = fixture(source);
        let mut draft = RuntimeDraft::new(initial.state.clone());
        let mut cursor = 14;
        let mut random = WorldRandom::new(initial.random).unwrap();
        let OutcomeStatus::Blocked(block) = interact(
            &mut draft,
            &initial.state,
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random,
        ) else {
            panic!("Unavailable interaction must reject")
        };
        let OutcomeBlockReason::InteractionUnavailable {
            interaction_uid,
            reason: InteractionFailure::AvailabilityUnmet { branch, condition },
            ..
        } = &block.reason
        else {
            panic!("Missing deciding Condition")
        };
        assert_eq!(*interaction_uid, 103);
        assert_eq!(
            *branch,
            if gate == "dragged" {
                InteractionBranch::Dragged
            } else {
                InteractionBranch::Target
            }
        );
        assert_eq!(condition.condition_uid, 100);
        assert_eq!(condition.rule_set_uid, set);
        assert_eq!(condition.rule_index, index);
        assert_eq!(condition.has_hint, has_hint);
        let wire = serde_json::to_value(EngineError::from(block)).unwrap();
        let mut condition =
            json!({"active":false,"conditionUid":100,"ruleIndex":index,"hasHint":has_hint});
        if let Some(set) = set {
            condition["ruleSetUid"] = json!(set)
        }
        assert_eq!(
            wire["domainData"],
            json!({"interactionUid":103,"branch":gate,"detail":{"reason":"availability-unmet","condition":condition}})
        );
        assert_eq!(draft.state, initial.state);
        assert!(draft.facts.is_empty());
        assert_eq!(cursor, 14);
        assert_eq!(random.state(), initial.random);
    }
}

// Receive executes target first, permits busy source work and preserves direct error precedence.
#[test]
fn receive_runs_target_first_and_preserves_busy_source_work() {
    let mut source = source();
    source["config"]["items"]["6"]["interactions"] = json!([]);
    source["config"]["items"]["14"]["interactions"][0] = json!({"uid":16,"on":"receive","selector":{"type":"any"},"receiver":{"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":1},{"type":"time","time":111}]},"dragged":{"type":"sequence","outcome":[{"type":"counter","counterUid":1,"delta":2},{"type":"time","time":222}]}});
    source["checkpoint"]["state"]["jobs"]
        .as_array_mut()
        .unwrap()
        .push(
            json!({"id":15,"ownerItemId":7,"productionUid":12,"durationMs":1000,"remainingMs":100}),
        );
    source["checkpoint"]["identityCursor"] = json!(15);
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let mut cursor = 15;
    let mut random = WorldRandom::new(initial.random).unwrap();
    assert!(matches!(
        interact(
            &mut draft,
            &initial.state,
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random
        ),
        OutcomeStatus::Accepted
    ));
    assert_eq!(f64::from(draft.state.time), 222.0);
    assert_eq!(draft.state.jobs, initial.state.jobs);
    let changed: Vec<_> = draft
        .facts
        .iter()
        .filter_map(|fact| {
            if let EngineFact::Event(GameEvent::CounterChanged { item_id, .. }) = fact {
                Some(*item_id)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(changed, [11, 7]);
    let mut failures = Vec::new();
    for (source_id, target_id, source_revision, target_revision) in [
        (999, 999, 999, 999),
        (7, 5, 8, 6),
        (7, 11, 999, 12),
        (7, 11, 8, 999),
    ] {
        let mut direct = RuntimeDraft::new(initial.state.clone());
        let command:ApplyReceiveCommand=serde_json::from_value(json!({"sourceItemId":source_id,"sourceRevision":source_revision,"targetItemId":target_id,"targetRevision":target_revision})).unwrap();
        let before_cursor = cursor;
        let error = apply_receive(
            &mut direct,
            &initial.state,
            &command,
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random,
        )
        .err()
        .unwrap();
        let wire = serde_json::to_value(error).unwrap();
        failures.push(json!({"tag":wire["domainTag"],"data":wire["domainData"]}));
        assert_eq!(direct.state, initial.state);
        assert!(direct.facts.is_empty());
        assert_eq!(cursor, before_cursor);
    }
    assert_eq!(
        failures,
        [
            json!({"tag":"InteractionSameItemError","data":{}}),
            json!({"tag":"InteractionRuleNotFoundError","data":{}}),
            json!({"tag":"RevisionConflictError","data":{"entityId":7}}),
            json!({"tag":"RevisionConflictError","data":{"entityId":11}})
        ]
    );
    let mut direct = RuntimeDraft::new(initial.state.clone());
    Rc::make_mut(&mut direct.state.spaces).push(
        serde_json::from_value(json!({"id":16,"ownerId":0,"creatingDef":5,"activeDef":5})).unwrap(),
    );
    Rc::make_mut(&mut direct.state.items)
        .iter_mut()
        .find(|item| item.id == 11)
        .unwrap()
        .location
        .space = 16;
    Rc::make_mut(&mut direct.state.items)
        .iter_mut()
        .find(|item| item.id == 11)
        .unwrap()
        .location
        .position
        .x = 0;
    let snapshot = direct.state.clone();
    serakki_engine::runtime_admission::assert_valid(&snapshot, &config).unwrap();
    let command: ApplyReceiveCommand = serde_json::from_value(
        json!({"sourceItemId":7,"sourceRevision":8,"targetItemId":11,"targetRevision":12}),
    )
    .unwrap();
    cursor = 16;
    let result = apply_receive(
        &mut direct,
        &snapshot,
        &command,
        &config,
        &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
        &mut random,
    )
    .unwrap();
    assert_eq!(result.target_before.location.space, 16);
    assert_eq!(
        (charge(&direct.state, 7), charge(&direct.state, 11)),
        (600, 300)
    );
    assert_eq!(direct.state.jobs, snapshot.jobs);
    assert!(matches!(
        direct.facts.first(),
        Some(EngineFact::Event(GameEvent::ItemInteracted { .. }))
    ));
    assert_eq!(cursor, 19);
    serakki_engine::runtime_admission::assert_valid(&direct.state, &config).unwrap();
}

// A blocked branch consumes the outer RNG. Checkpoint restore preserves that stream and IDs.
#[test]
fn blocked_counter_branch_retries_consistently_after_capacity_release_and_restore() {
    let mut source = source();
    source["config"]["items"]["6"]["interactions"][0]["dragged"] = json!({"type":"roll-set","sets":[{"type":"sequence","weight":1,"outcome":[{"type":"counter","counterUid":1,"delta":1}]},{"type":"sequence","weight":1,"outcome":[{"type":"counter","counterUid":1,"delta":3}]}]});
    source["config"]["items"]["6"]["interactions"][0]["receiver"] = json!({"type":"sequence","outcome":[{"type":"item","subject":"item","placement":"drop","itemUid":20,"quantity":{"min":1,"max":1}}]});
    let (config, initial) = fixture(source);
    let mut original = Runtime::new(initial.clone()).unwrap();
    let status = original
        .transact(&config, |facts, draft, random, identity| {
            Ok(interact(draft, facts, &config, identity, random))
        })
        .unwrap();
    assert!(matches!(
        status,
        OutcomeStatus::Blocked(OutcomeBlock {
            reason: OutcomeBlockReason::PlacementUnavailable {
                quantity: 1,
                remaining_quantity: 1,
                ..
            },
            ..
        })
    ));
    assert_eq!(original.checkpoint().state, initial.state);
    assert_ne!(original.checkpoint().random, initial.random);
    assert_eq!(original.checkpoint().sequence, initial.sequence + 1);
    assert!(original.events().is_empty());
    let checkpoint: Checkpoint =
        serde_json::from_slice(&serde_json::to_vec(original.checkpoint()).unwrap()).unwrap();
    let mut restored = Runtime::new(checkpoint).unwrap();
    for candidate in [&mut original, &mut restored] {
        candidate
            .transact(&config, |_, draft, random, identity| {
                remove_self(draft, &5, &config)?;
                let facts = draft.state.clone();
                assert!(matches!(
                    interact(draft, &facts, &config, identity, random),
                    OutcomeStatus::Accepted
                ));
                assert_eq!(
                    draft
                        .state
                        .items
                        .iter()
                        .filter(|item| item.item_uid == 20)
                        .count(),
                    1
                );
                Ok(())
            })
            .unwrap();
    }
    assert_eq!(restored.checkpoint(), original.checkpoint());
    assert_eq!(restored.events(), original.events());
    assert!(matches!(charge(&original.checkpoint().state, 7), 500 | 700));
}

// A configured later branch must reject when the first branch pays away its subject.
#[test]
fn a_consumed_later_subject_rolls_back_the_accepted_first_branch() {
    let mut source = source();
    source["checkpoint"]["state"]["jobs"]
        .as_array_mut()
        .unwrap()
        .retain(|job| job["ownerItemId"] != 11);
    source["config"]["items"]["6"]["interactions"][0]["dragged"] = json!({"type":"sequence","outcome":[{"type":"order","target":{"type":"self"},"productionUid":13}]});
    source["config"]["items"]["6"]["interactions"][0]["receiver"] =
        json!({"type":"sequence","outcome":[]});
    let (config, initial) = fixture(source);
    let mut draft = RuntimeDraft::new(initial.state.clone());
    let mut cursor = 14;
    let mut random = WorldRandom::new(initial.random).unwrap();
    assert!(matches!(
        interact(
            &mut draft,
            &initial.state,
            &config,
            &mut RuntimeIdAllocator::new(&mut cursor).unwrap(),
            &mut random
        ),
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
    assert_eq!(cursor, 16);
}
