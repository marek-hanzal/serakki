#include "movement/movement.hpp"

#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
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

namespace serakki::random {
class RandomService;
}

namespace neon {

class OutcomeExecutor;

using serakki::runtime::Runtime;
using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::item::record::InteractionRecord;
using serakki::item::record::MoveRecord;
using serakki::item::record::PlaceRecord;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

OutcomeStatus MovementService::execute_move(
    Runtime &world,
    serakki::record::Records &records,
    const SelectedMove &mv,
    serakki::runtime::undo::Mark pop_mark,
    RandomService &random,
    std::uint16_t &remaining_moves,
    OutcomeExecutor &executor
) {
    const Slot src = world.items().find(mv.owner_id);
    if (src == kNoSlot || world.items().definition_index(src) != mv.owner_def.idx) return {};
    if (world.items().hold(src) != 0) return std::unexpected(serakki::outcome::held(mv.owner_id));
    if (remaining_moves == 0) return {};
    --remaining_moves;

    const BoardLocation prev = world.items().location(src);
    const auto step = serakki::routing::next(world, src, mv.target, random, routing_scratch_);
    if (!step) return std::unexpected(OutcomeRefusal{MoveRefusal{MoveBlockReason::no_route}, "no-route"});

    const BoardLocation dst{step->cell, prev.space};
    if (step->contact_slot == kNoSlot) {
        const Slot sp_slot = world.items().space_slot(src);
        world.relocate_item(src, sp_slot, dst.x, dst.y, true);
        records.append(MoveRecord{mv.owner_id, mv.owner_def.uid, prev, dst});
        records.append(PlaceRecord{mv.owner_id, mv.owner_def.uid, prev, dst, mv.owner_id});
        return {};
    }

    const Slot tgt = step->contact_slot;
    const Identity tgt_id = world.items().id(tgt);
    const Uid tgt_uid = world.item_uid(tgt);
    const BoardLocation tgt_loc = world.items().location(tgt);
    const auto *contact = serakki::contact::select(
        cfg_, world.items().definition_index(src), world.items().definition_index(tgt)
    );
    if (!contact) {
        return std::unexpected(
            OutcomeRefusal{MoveRefusal{MoveBlockReason::no_interaction}, "no-interaction"}
        );
    }

    const auto rmark = records.mark();
    const std::uint32_t mv_idx = records.reserve();
    const std::uint32_t int_idx = records.reserve();
    auto status = serakki::contact::apply(
        world, records, pop_mark, src, tgt, *contact, random, cond_, planner_, executor
    );
    if (!status) {
        records.truncate(rmark);
        return status;
    }
    records.fill(mv_idx, MoveRecord{mv.owner_id, mv.owner_def.uid, prev, dst});
    records.fill(
        int_idx,
        InteractionRecord{
            prev.space,
            mv.owner_id,
            mv.owner_def.uid,
            tgt_id,
            tgt_uid,
            contact->header.uid,
            contact->header.on == ContactOn::receive,
            true,
            tgt_loc,
        }
    );
    return {};
}

} // namespace neon
