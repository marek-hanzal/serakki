#include "move/fn/execute.hpp"

#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "move/schema/selection.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/outcome_types.hpp"
#include "record/service/records.hpp"
#include "routing/fn/next.hpp"
#include "routing/schema/step.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <string>

namespace serakki::move {

using neon::ContactOn;
using neon::kNoSlot;
using neon::MoveBlockReason;
using neon::MoveRefusal;
using neon::OutcomeRefusal;
using neon::OutcomeStatus;
using BoardLocation = serakki::board::location::Location;
using serakki::identity::Identity;
using serakki::item::record::InteractionRecord;
using serakki::item::record::MoveRecord;
using serakki::item::record::PlaceRecord;
using serakki::random::RandomService;
using serakki::record::Records;
using serakki::runtime::Runtime;
using serakki::runtime::undo::Mark;
using serakki::slot::Slot;
using serakki::uid::Uid;

OutcomeStatus execute(
    Runtime &runtime,
    Records &records,
    const Selection &selection,
    Mark population_mark,
    RandomService &random,
    std::uint16_t &remaining_moves,
    serakki::routing::Scratch &scratch,
    serakki::condition::Scratch &condition_scratch,
    serakki::outcome::plan::Scratch &plan_scratch,
    neon::OutcomeExecutor &executor
) {
    const auto &items = runtime.items();
    const Slot source = items.find(selection.owner_id);
    if (source == kNoSlot || items.definition_index(source) != selection.owner_def.idx) return {};
    if (items.hold(source) != 0) return std::unexpected(serakki::outcome::held(selection.owner_id));
    if (remaining_moves == 0) return {};
    --remaining_moves;

    const BoardLocation previous = items.location(source);
    const auto step = serakki::routing::next(runtime, source, selection.target, random, scratch);
    if (!step) return std::unexpected(OutcomeRefusal{MoveRefusal{MoveBlockReason::no_route}, "no-route"});

    const BoardLocation destination{step->cell, previous.space};
    if (step->contact_slot == kNoSlot) {
        const Slot space = items.space_slot(source);
        runtime.relocate_item(source, space, destination.x, destination.y, true);
        records.append(MoveRecord{selection.owner_id, selection.owner_def.uid, previous, destination});
        records.append(PlaceRecord{
            selection.owner_id, selection.owner_def.uid, previous, destination, selection.owner_id,
        });
        return {};
    }

    const Slot target = step->contact_slot;
    const Identity target_id = items.id(target);
    const Uid target_uid = runtime.item_uid(target);
    const BoardLocation target_location = items.location(target);
    const auto *contact = serakki::contact::select(
        runtime.config(), items.definition_index(source), items.definition_index(target)
    );
    if (!contact) {
        return std::unexpected(
            OutcomeRefusal{MoveRefusal{MoveBlockReason::no_interaction}, "no-interaction"}
        );
    }

    const auto record_mark = records.mark();
    const std::uint32_t move_record = records.reserve();
    const std::uint32_t contact_record = records.reserve();
    auto status = serakki::contact::apply(
        runtime, records, population_mark, source, target, *contact, random, condition_scratch, plan_scratch, executor
    );
    if (!status) {
        records.truncate(record_mark);
        return status;
    }
    records.fill(move_record, MoveRecord{selection.owner_id, selection.owner_def.uid, previous, destination});
    records.fill(
        contact_record,
        InteractionRecord{
            previous.space,
            selection.owner_id,
            selection.owner_def.uid,
            target_id,
            target_uid,
            contact->header.uid,
            contact->header.on == ContactOn::receive,
            true,
            target_location,
        }
    );
    return {};
}

}
