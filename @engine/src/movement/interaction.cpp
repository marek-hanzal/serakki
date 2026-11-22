// long-file: 528 lines; MovementService applies the same Board contact rules to direct interactions, routed moves and drops.
#include "skb3-drop/schema/kind.hpp"
#include "skb3-drop/schema/reason.hpp"
#include "movement/movement.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "error/failure.hpp"
#include "outcome/executor.hpp"
#include "outcome/planner.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "outcome/outcome_types.hpp"
#include "record/service/records.hpp"
#include "routing/fn/next.hpp"
#include "routing/schema/step.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"

#include <array>
#include <type_traits>
#include <cstddef>
#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::random {
class RandomService;
}

namespace neon {

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;

using serakki::item::record::InteractionRecord;
using serakki::item::record::MoveRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::SwapRecord;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

OutcomeStatus held_status(Identity id) {
    return std::unexpected(OutcomeRefusal{HeldRefusal{id}, "The Item is held by an interaction."});
}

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

const InteractionDef *MovementService::select_contact(DefIdx dragged, DefIdx target) const noexcept {
    const InteractionHit hit = cfg_.lookup_interaction(dragged, target);
    if (hit.kind == InteractionHit::kNone) return nullptr;
    const DefIdx owner = hit.kind == InteractionHit::kApply ? dragged : target;
    return &cfg_.item(owner).interactions[hit.rule_index];
}

OutcomeStatus MovementService::run_interaction(
    Runtime &world,
    serakki::record::Records &records,
    serakki::runtime::undo::Mark pop_mark,
    Slot source_slot,
    Slot target_slot,
    const InteractionDef &contact,
    RandomService &random,
    OutcomeExecutor &executor
) {
    const Identity src_id = world.items().id(source_slot);
    const Identity tgt_id = world.items().id(target_slot);
    if (world.items().hold(source_slot) != 0) return held_status(src_id);
    if (world.items().hold(target_slot) != 0) return held_status(tgt_id);

    const serakki::runtime::undo::Mark ctx_mark = world.undo_mark();
    const Slot rule_owner = (contact.header.on == ContactOn::apply) ? source_slot : target_slot;
    const DefIdx owner_def = world.items().definition_index(rule_owner);
    const Identity owner_id = world.items().id(rule_owner);
    const DefIdx src_def = world.items().definition_index(source_slot);
    const DefIdx tgt_def = world.items().definition_index(target_slot);
    const BoardLocation src_loc = world.items().location(source_slot);
    const BoardLocation tgt_loc = world.items().location(target_slot);

    std::array<SelectedPlan, 2> plans;
    std::array<Identity, 2> subj_ids{};
    std::array<DefIdx, 2> subj_defs{};
    std::array<bool, 2> is_receiver{};
    std::size_t count = 0;

    auto prepare_branch = [&](bool receiver) -> OutcomeStatus {
        const auto prog_opt = receiver ? contact.receiver : contact.dragged;
        if (!prog_opt) return {};
        const Slot subj_slot = receiver ? target_slot : source_slot;
        const Identity subj_id = receiver ? tgt_id : src_id;
        const DefIdx subj_def = receiver ? tgt_def : src_def;
        const BoardLocation orig = receiver ? tgt_loc : src_loc;

        EvalFrame ef{
            world,
            pop_mark,
            ctx_mark,
            ctx_mark,
            subj_slot,
            subj_id,
            orig,
            {cfg_.item(owner_def).uid, owner_def},
        };
        const auto &prog = cfg_.outcome(*prog_opt);
        if (!prog.available) throw Failure(WireErrorCode::invalid_runtime, prog.available.error().message);
        if (prog.available->uid != 0) {
            const auto gate = cond_.evaluate(*prog.available, ef, true);
            if (!gate.active) {
                return std::unexpected(OutcomeRefusal{
                    InteractionRefusal{contact.header.uid, receiver, 0, gate},
                    "Selected interaction is unavailable.",
                });
            }
        }
        OutcomeFrame of{ef, tgt_loc, tgt_id};
        planner_.prepare_admitted(*prog_opt, of, random, plans[count]);
        subj_ids[count] = subj_id;
        subj_defs[count] = subj_def;
        is_receiver[count] = receiver;
        ++count;
        return {};
    };

    const bool receiver_first = (contact.header.on == ContactOn::receive);
    if (auto st = prepare_branch(receiver_first); !st) return st;
    if (auto st = prepare_branch(!receiver_first); !st) return st;

    const auto rmark = records.mark();
    Savepoint sp(world);
    try {
        if (const Slot live_owner = world.items().find(owner_id); live_owner != kNoSlot) {
            (void)world.revise_item(live_owner);
        }
        for (std::size_t i = 0; i < count; ++i) {
            const Slot live = world.items().find(subj_ids[i]);
            if (live == kNoSlot || world.items().definition_index(live) != subj_defs[i]) {
                records.truncate(rmark);
                return std::unexpected(OutcomeRefusal{
                    InteractionRefusal{contact.header.uid, is_receiver[i], subj_ids[i], {}},
                    "Selected interaction is unavailable.",
                });
            }
            if (auto st = executor.apply(world, records, plans[i], random); !st) {
                records.truncate(rmark);
                return st;
            }
        }
        sp.commit();
    } catch (...) {
        records.truncate(rmark);
        throw;
    }
    return {};
}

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
    if (world.items().hold(src) != 0) return held_status(mv.owner_id);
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
    const auto contact = select_contact(world.items().definition_index(src), world.items().definition_index(tgt));
    if (!contact) {
        return std::unexpected(
            OutcomeRefusal{MoveRefusal{MoveBlockReason::no_interaction}, "no-interaction"}
        );
    }

    const auto rmark = records.mark();
    const std::uint32_t mv_idx = records.reserve();
    const std::uint32_t int_idx = records.reserve();
    auto st = run_interaction(world, records, pop_mark, src, tgt, *contact, random, executor);
    if (!st) {
        records.truncate(rmark);
        return st;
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

ReceiveResult MovementService::execute_receive(
    Runtime &world,
    serakki::record::Records &records,
    const ReceiveCommand &cmd,
    RandomService &random,
    OutcomeExecutor &executor
) {
    if (cmd.source == cmd.target)
        throw Failure(WireErrorCode::interaction_same_item, "Interaction requires distinct Items.");
    auto require_part = [&](Identity id) -> Slot {
        const Slot s = world.items().find(id);
        if (s == kNoSlot) {
            throw Failure(
                WireErrorCode::item_not_found,
                {{FailureField::item_id, id}},
                "Interaction participant is missing."
            );
        }
        return s;
    };
    const Slot src = require_part(cmd.source);
    const Slot tgt = require_part(cmd.target);
    if (world.items().revision(src) != cmd.source_rev) {
        throw Failure(
            WireErrorCode::revision_conflict,
            {{FailureField::entity_id, cmd.source}},
            "Interaction participant revision is stale."
        );
    }
    if (world.items().revision(tgt) != cmd.target_rev) {
        throw Failure(
            WireErrorCode::revision_conflict,
            {{FailureField::entity_id, cmd.target}},
            "Interaction participant revision is stale."
        );
    }
    if (world.items().hold(src) != 0) throw outcome_refusal_to_failure(held_status(cmd.source).error());
    if (world.items().hold(tgt) != 0) throw outcome_refusal_to_failure(held_status(cmd.target).error());

    const auto contact = select_contact(world.items().definition_index(src), world.items().definition_index(tgt));
    if (!contact)
        throw Failure(WireErrorCode::interaction_rule_not_found, "No interaction rule matches.");

    ReceiveResult res{};
    res.source_before = records.store_capture(world.read_item_state(src, true));
    res.target_before = records.store_capture(world.read_item_state(tgt, true));
    const BoardLocation src_loc = world.items().location(src);
    const Uid src_uid = world.item_uid(src);
    const Uid tgt_uid = world.item_uid(tgt);

    const std::uint32_t prefix = records.reserve();
    const serakki::runtime::undo::Mark pop_mark = world.undo_mark();
    auto st = run_interaction(world, records, pop_mark, src, tgt, *contact, random, executor);
    if (!st) throw outcome_refusal_to_failure(st.error());

    res.interaction = InteractionRecord{
        src_loc.space,
        cmd.source,
        src_uid,
        cmd.target,
        tgt_uid,
        contact->header.uid,
        contact->header.on == ContactOn::receive,
        false,
        {},
    };
    records.fill(prefix, res.interaction);
    if (const Slot live = world.items().find(cmd.source); live != kNoSlot)
        res.source_after = records.store_capture(world.read_item_state(live, true));
    if (const Slot live = world.items().find(cmd.target); live != kNoSlot)
        res.target_after = records.store_capture(world.read_item_state(live, true));
    return res;
}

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
    const auto contact = select_contact(world.items().definition_index(src), world.items().definition_index(tgt));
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
    // Release matching hold first if caller supplied one.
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
        auto st = run_interaction(world, records, pop_mark, src, tgt, *plan.contact, random, executor);
        if (!st) {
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
