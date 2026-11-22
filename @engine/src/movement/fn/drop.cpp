// long-file: 275 lines; owns exact and semantic Drop admission for preview and settlement, including hold release and results.
#include "movement/movement.hpp"
#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "contact/fn/apply.hpp"
#include "contact/fn/select.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "record/service/records.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-drop/schema/kind.hpp"
#include "skb3-drop/schema/reason.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <type_traits>
#include <utility>
#include <variant>

namespace serakki::random {
class RandomService;
}

namespace neon {

class OutcomeExecutor;

using serakki::runtime::Runtime;
using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::item::record::InteractionRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::SwapRecord;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

/*
 * Keeps the original revision and location in the reply when contact retires the actor.
 */
InteractedActor build_actor_result(
    Identity id,
    Identity prev_rev,
    BoardLocation prev_loc,
    const Runtime &after
) {
    InteractedActor res{id, prev_rev, prev_loc, {}};
    if (const Slot live = after.items().find(id); live != kNoSlot) {
        const auto &items = after.items();
        res.current = CurrentActor{id, after.item_uid(live), items.revision(live), items.location(live)};
    }
    return res;
}

} // namespace

template <typename Cmd>
MovementService::DropPlan MovementService::classify_drop(const Runtime &world, const Cmd &cmd) const {
    constexpr bool exact = std::is_same_v<Cmd, ExactDropCommand>;
    auto rej = [](serakki::skb3::drop::Reason r) -> DropPlan {
        return {serakki::skb3::drop::Kind::reject, r, kNoSlot, kNoSlot, {}};
    };

    const Slot src = world.items().find(cmd.source.id);
    if (cmd.hold && (src == kNoSlot || world.items().hold(src) != cmd.hold))
        return rej(serakki::skb3::drop::Reason::stale_source);

    const bool same_loc = (cmd.source.location == cmd.target);
    if constexpr (exact) {
        if (same_loc) return {serakki::skb3::drop::Kind::ignored, {}, kNoSlot, kNoSlot, {}};
    }
    if (src == kNoSlot) return rej(serakki::skb3::drop::Reason::stale_source);
    if constexpr (exact) {
        if (world.items().revision(src) != cmd.source.rev) return rej(serakki::skb3::drop::Reason::stale_source);
    } else {
        if (world.item_uid(src) != cmd.source.def_uid) return rej(serakki::skb3::drop::Reason::stale_source);
    }
    if (world.items().hold(src) != 0 && world.items().hold(src) != cmd.hold)
        return rej(serakki::skb3::drop::Reason::blocked);
    if (world.items().location(src) != cmd.source.location) return rej(serakki::skb3::drop::Reason::stale_source);
    if (same_loc) return {serakki::skb3::drop::Kind::ignored, {}, src, kNoSlot, {}};

    if (!cmd.occupant) {
        if (world.items().location(src).space != cmd.target.space)
            return rej(serakki::skb3::drop::Reason::invalid_target);
        const Slot sp_slot = world.spaces().find(cmd.target.space);
        if (sp_slot == kNoSlot) {
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space, cmd.target.space}},
                "Space instance is missing."
            );
        }
        const auto &board = world.spaces()[sp_slot];
        const Slot occ = serakki::board::occupant(board, cmd.target.x, cmd.target.y);
        if (occ != kNoSlot && world.items().id(occ) != cmd.source.id)
            return rej(serakki::skb3::drop::Reason::occupied);
        if (!cfg_.space(board.active_def).contains(cmd.target.x, cmd.target.y))
            return rej(serakki::skb3::drop::Reason::invalid_target);
        return {serakki::skb3::drop::Kind::move, {}, src, kNoSlot, {}};
    }

    const Slot tgt = world.items().find(cmd.occupant->id);
    if (tgt == kNoSlot) return rej(serakki::skb3::drop::Reason::stale_target);
    if constexpr (exact) {
        if (world.items().revision(tgt) != cmd.occupant->rev) return rej(serakki::skb3::drop::Reason::stale_target);
    } else {
        if (world.item_uid(tgt) != cmd.occupant->def_uid) return rej(serakki::skb3::drop::Reason::stale_target);
    }
    if (world.items().hold(tgt) != 0) return rej(serakki::skb3::drop::Reason::blocked);
    if (world.items().location(tgt) != cmd.target) return rej(serakki::skb3::drop::Reason::stale_target);
    if (world.items().location(src).space != cmd.target.space)
        return rej(serakki::skb3::drop::Reason::invalid_target);
    const auto *contact = serakki::contact::select(
        cfg_, world.items().definition_index(src), world.items().definition_index(tgt)
    );
    return {
        contact ? serakki::skb3::drop::Kind::interaction : serakki::skb3::drop::Kind::swap,
        {},
        src,
        tgt,
        contact,
    };
}

serakki::skb3::drop::Kind MovementService::preview_drop(const Runtime &world, const DropCommand &cmd) const {
    return std::visit([&](const auto &c) { return classify_drop(world, c).kind; }, cmd);
}

template <typename Cmd>
DropResult MovementService::run_drop(
    Runtime &world,
    serakki::record::Records &records,
    const Cmd &cmd,
    RandomService &random,
    OutcomeExecutor &executor
) {
    /*
     * A matching hold is consumed before classification so contact admission
     * sees the released source, including when the drop will be rejected.
     */
    if (cmd.hold) {
        const Slot src = world.items().find(cmd.source.id);
        if (src == kNoSlot || world.items().hold(src) != cmd.hold) {
            return DropRejected{
                serakki::skb3::drop::Reason::stale_source,
                cmd.source.id,
                cmd.occupant ? cmd.occupant->id : 0,
            };
        }
        world.release_hold(src);
    }

    Cmd unheld_cmd = cmd;
    unheld_cmd.hold = 0;
    const DropPlan plan = classify_drop(world, unheld_cmd);

    const auto drop_rmark = records.mark();
    try {
    switch (plan.kind) {
    case serakki::skb3::drop::Kind::ignored:
        return DropIgnored{cmd.source.id, cmd.source.location};
    case serakki::skb3::drop::Kind::reject:
        return DropRejected{plan.reason, cmd.source.id, cmd.occupant ? cmd.occupant->id : 0};
    case serakki::skb3::drop::Kind::move: {
        const Slot src = plan.source_slot;
        const BoardLocation prev = world.items().location(src);
        const Uid uid = world.item_uid(src);
        const Slot dst_sp = world.spaces().find(cmd.target.space);
        world.relocate_item(src, dst_sp, cmd.target.x, cmd.target.y, true);
        records.append(PlaceRecord{cmd.source.id, uid, prev, cmd.target, cmd.source.id});
        return DropMoved{{cmd.source.id, world.items().revision(src), prev, cmd.target}};
    }
    case serakki::skb3::drop::Kind::swap: {
        const Slot src = plan.source_slot;
        const Slot tgt = plan.target_slot;
        const BoardLocation src_prev = world.items().location(src);
        const BoardLocation tgt_prev = world.items().location(tgt);
        const Uid src_uid = world.item_uid(src);
        const Uid tgt_uid = world.item_uid(tgt);
        const Identity tgt_id = world.items().id(tgt);
        world.swap_items(src, tgt);
        records.append(SwapRecord{cmd.source.id, src_uid, tgt_id, tgt_uid, src_prev, tgt_prev});
        return DropSwapped{
            {cmd.source.id, world.items().revision(src), src_prev, tgt_prev},
            {tgt_id, world.items().revision(tgt), tgt_prev, src_prev},
        };
    }
    case serakki::skb3::drop::Kind::interaction: {
        const Slot src = plan.source_slot;
        const Slot tgt = plan.target_slot;
        const Identity tgt_id = world.items().id(tgt);
        const Identity src_prev_rev = world.items().revision(src);
        const Identity tgt_prev_rev = world.items().revision(tgt);
        const BoardLocation src_prev_loc = world.items().location(src);
        const BoardLocation tgt_prev_loc = world.items().location(tgt);
        const Uid src_uid = world.item_uid(src);
        const Uid tgt_uid = world.item_uid(tgt);

        const std::uint32_t prefix = records.reserve();
        const serakki::runtime::undo::Mark pop_mark = world.undo_mark();
        const auto status = serakki::contact::apply(
            world, records, pop_mark, src, tgt, *plan.contact, random, cond_, planner_, executor
        );
        if (!status) {
            records.truncate(drop_rmark);
            return DropRejected{serakki::skb3::drop::Reason::blocked, cmd.source.id, tgt_id};
        }

        records.fill(
            prefix,
            InteractionRecord{
                src_prev_loc.space,
                cmd.source.id,
                src_uid,
                tgt_id,
                tgt_uid,
                plan.contact->header.uid,
                plan.contact->header.on == ContactOn::receive,
                false,
                {},
            }
        );
        return DropInteracted{
            plan.contact->header.uid,
            plan.contact->header.on,
            build_actor_result(cmd.source.id, src_prev_rev, src_prev_loc, world),
            {build_actor_result(tgt_id, tgt_prev_rev, tgt_prev_loc, world), tgt_uid},
        };
    }
    }
    } catch (const Failure &err) {
        records.truncate(drop_rmark);
        const Identity tgt_id = cmd.occupant ? cmd.occupant->id : 0;
        if (err.wire_code() == WireErrorCode::interaction_same_item) {
            return DropRejected{serakki::skb3::drop::Reason::blocked, cmd.source.id, tgt_id};
        }
        if (err.wire_code() == WireErrorCode::interaction_rule_not_found) {
            return DropRejected{serakki::skb3::drop::Reason::invalid_target, cmd.source.id, tgt_id};
        }
        if (err.wire_code() == WireErrorCode::item_not_found) {
            const Identity missing = err.item_id().value_or(0);
            return DropRejected{
                missing == tgt_id ? serakki::skb3::drop::Reason::stale_target : serakki::skb3::drop::Reason::stale_source,
                cmd.source.id,
                tgt_id,
            };
        }
        throw;
    }
    std::unreachable();
}

DropResult MovementService::execute_drop(
    Runtime &world,
    serakki::record::Records &records,
    const DropCommand &cmd,
    RandomService &random,
    OutcomeExecutor &executor
) {
    return std::visit([&](const auto &c) { return run_drop(world, records, c, random, executor); }, cmd);
}

} // namespace neon
