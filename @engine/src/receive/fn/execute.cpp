#include "receive/fn/execute.hpp"

#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/outcome_types.hpp"
#include "receive/schema/command.hpp"
#include "receive/schema/result.hpp"
#include "record/service/records.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <string>

namespace serakki::receive {

using neon::ContactOn;
using neon::Failure;
using neon::FailureField;
using neon::kNoSlot;
using neon::outcome_refusal_to_failure;
using neon::WireErrorCode;
using BoardLocation = serakki::board::location::Location;
using serakki::identity::Identity;
using serakki::item::record::InteractionRecord;
using serakki::slot::Slot;
using serakki::uid::Uid;

Result execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const Command &command,
    serakki::random::RandomService &random,
    serakki::condition::Scratch &condition_scratch,
    neon::OutcomePlanner &planner,
    neon::OutcomeExecutor &executor
) {
    if (command.source == command.target)
        throw Failure(WireErrorCode::interaction_same_item, "Interaction requires distinct Items.");

    const auto &items = runtime.items();
    auto require_participant = [&](Identity id) -> Slot {
        const Slot slot = items.find(id);
        if (slot == kNoSlot) {
            throw Failure(
                WireErrorCode::item_not_found,
                {{FailureField::item_id, id}},
                "Interaction participant is missing."
            );
        }
        return slot;
    };
    const Slot source = require_participant(command.source);
    const Slot target = require_participant(command.target);
    if (items.revision(source) != command.source_revision) {
        throw Failure(
            WireErrorCode::revision_conflict,
            {{FailureField::entity_id, command.source}},
            "Interaction participant revision is stale."
        );
    }
    if (items.revision(target) != command.target_revision) {
        throw Failure(
            WireErrorCode::revision_conflict,
            {{FailureField::entity_id, command.target}},
            "Interaction participant revision is stale."
        );
    }
    if (items.hold(source) != 0) throw outcome_refusal_to_failure(serakki::outcome::held(command.source));
    if (items.hold(target) != 0) throw outcome_refusal_to_failure(serakki::outcome::held(command.target));

    const auto *rule = serakki::contact::select(
        runtime.config(), items.definition_index(source), items.definition_index(target)
    );
    if (!rule) throw Failure(WireErrorCode::interaction_rule_not_found, "No interaction rule matches.");

    Result result{};
    result.source_before = records.store_capture(runtime.read_item_state(source, true));
    result.target_before = records.store_capture(runtime.read_item_state(target, true));
    const BoardLocation source_location = items.location(source);
    const Uid source_uid = runtime.item_uid(source);
    const Uid target_uid = runtime.item_uid(target);

    /*
     * Reserve the parent record first so it is published before records
     * made by its branches.
     */
    const std::uint32_t record_index = records.reserve();
    const auto population_mark = runtime.undo_mark();
    const auto status = serakki::contact::apply(
        runtime, records, population_mark, source, target, *rule, random, condition_scratch, planner, executor
    );
    if (!status) throw outcome_refusal_to_failure(status.error());

    result.interaction = InteractionRecord{
        source_location.space,
        command.source,
        source_uid,
        command.target,
        target_uid,
        rule->header.uid,
        rule->header.on == ContactOn::receive,
        false,
        {},
    };
    records.fill(record_index, result.interaction);
    if (const Slot live = items.find(command.source); live != kNoSlot)
        result.source_after = records.store_capture(runtime.read_item_state(live, true));
    if (const Slot live = items.find(command.target); live != kNoSlot)
        result.target_after = records.store_capture(runtime.read_item_state(live, true));
    return result;
}

}
