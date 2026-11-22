#include "production/production.hpp"

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "production/material_allocator.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <stdexcept>
#include <utility>
#include <optional>
#include <span>
#include <string>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;

Failure start_refusal_to_failure(StartRefusal r) {
    switch (r.block) {
    case StartBlock::held:
        return Failure(
            WireErrorCode::item_held,
            {{FailureField::item_id, r.owner}},
            "The Item is held by an interaction."
        );
    case StartBlock::busy:
        return Failure(
            WireErrorCode::job_owner_busy,
            {{FailureField::owner_item_id, r.owner},
             {FailureField::job_ids, SingleJobRef{r.blocking_job}}},
            "Production owner already has paid work."
        );
    case StartBlock::available:
    case StartBlock::run_while:
        return Failure(
            WireErrorCode::line_run_unavailable,
            {{FailureField::owner_item_id, r.owner},
             {FailureField::production_uid, r.recipe},
             {FailureField::reason, "disabled"}},
            "Production cannot start."
        );
    case StartBlock::shortage:
        return Failure(
            WireErrorCode::line_run_unavailable,
            {{FailureField::owner_item_id, r.owner},
             {FailureField::production_uid, r.recipe},
             {FailureField::reason, "input-unavailable"},
             {FailureField::input_index, static_cast<std::uint64_t>(r.input_index)}},
            "Production cannot start."
        );
    }
    std::unreachable();
}

std::expected<Slot, StartRefusal> ProductionService::start(
    World &world,
    ReceiptArena &receipts,
    Slot owner_slot,
    DefIdx recipe_idx,
    const EvalFrame &gate_frame
) {
    const Identity owner_id = owner_slot != kNoSlot ? world.item_id(owner_slot) : 0;
    if (owner_id == 0) {
        throw Failure(
            WireErrorCode::item_not_found,
            {{FailureField::item_id, gate_frame.subject_id}},
            "Production owner is missing."
        );
    }
    const DefIdx def_idx = world.item_def(owner_slot);
    const auto &recipe = cfg_.recipe(recipe_idx);
    if (recipe.owner_item != def_idx) {
        throw Failure(
            WireErrorCode::production_line_not_found,
            {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe.uid}},
            "Production recipe is missing."
        );
    }

    EvalFrame gates = gate_frame;
    gates.author = {cfg_.item(def_idx).uid, def_idx};
    const bool avail =
        recipe.available_idx == kNoDef || cond_.evaluate_bound(recipe.available_idx, gates, false).active;
    const bool run_w =
        recipe.run_while_idx == kNoDef || cond_.evaluate_bound(recipe.run_while_idx, gates, false).active;

    if (world.item_hold(owner_slot) != 0)
        return std::unexpected(StartRefusal{StartBlock::held, owner_id, recipe.uid});
    if (const Slot jslot = world.item_job_slot(owner_slot); jslot != kNoSlot)
        return std::unexpected(StartRefusal{StartBlock::busy, owner_id, recipe.uid, world.job(jslot).id});
    if (!avail)
        return std::unexpected(StartRefusal{StartBlock::available, owner_id, recipe.uid});
    if (!run_w)
        return std::unexpected(StartRefusal{StartBlock::run_while, owner_id, recipe.uid});
    if (const auto shortage = alloc_.resolve_admitted(world, owner_slot, recipe))
        return std::unexpected(StartRefusal{StartBlock::shortage, owner_id, recipe.uid, 0, *shortage});

    const serakki::board::location::Location origin = world.item_loc(owner_slot);
    const std::uint32_t prefix = receipts.reserve();
    const Slot job_slot = world.create_job(owner_slot, recipe_idx);
    const Identity job_id = world.job(job_slot).id;
    pay(world, receipts, owner_id);
    if (world.find_job(job_id) == kNoSlot)
        throw std::logic_error("Material cleanup destroyed its consumer.");
    receipts.fill(
        prefix,
        WorkReceipt{WorkEventKind::started, origin.space, job_id, owner_id, cfg_.item(def_idx).uid, recipe.uid}
    );
    return job_slot;
}

std::expected<void, Identity>
ProductionService::cancel(World &world, ReceiptArena &receipts, Slot job_slot) {
    const auto jr = world.job(job_slot);
    const Slot owner_slot = world.find_item(jr.owner_id);
    if (owner_slot == kNoSlot) throw std::logic_error("Paid Job lost its live owner.");
    if (world.item_hold(owner_slot) != 0) return std::unexpected(jr.owner_id);
    const Identity sp_id = world.item_loc(owner_slot).space;
    const Uid def_uid = world.item_uid(owner_slot);
    const Uid recipe_uid = cfg_.recipe(jr.recipe_idx).uid;
    world.erase_job(job_slot);
    receipts.append(WorkReceipt{WorkEventKind::cancelled, sp_id, jr.id, jr.owner_id, def_uid, recipe_uid});
    return {};
}

void ProductionService::pay(World &world, ReceiptArena &receipts, Identity consumer) {
    const Uid home_uid = cfg_.start().current_space.uid;
    for (const auto &claim : alloc_.claims()) {
        if (world.item_id(claim.item_slot) != claim.item_id || world.item_hold(claim.item_slot) != 0)
            throw std::logic_error("Admitted material cohort became stale.");
        const serakki::board::location::Location loc = world.item_loc(claim.item_slot);
        const Uid def_uid = world.item_uid(claim.item_slot);
        auto report = world.retire_item_tree(claim.item_slot, home_uid);
        for (const auto &ab : report.aborted_jobs) {
            if (ab.owner_id == claim.item_id) {
                receipts.append(
                    WorkReceipt{WorkEventKind::owner_removed, ab.space, ab.job_id, ab.owner_id, ab.owner_uid, ab.recipe_uid}
                );
            }
        }
        if (report.evacuated_from) {
            receipts.append(NavReceipt{report.evacuated_from, report.evacuated_to, report.evacuated_def});
        }
        for (auto &ci : report.items) {
            const auto cap = receipts.store_capture(std::move(ci));
            receipts.append(RemoveReceipt{cap});
        }
        receipts.append(ConsumeReceipt{loc.space, claim.item_id, consumer, def_uid, loc});
    }
}

} // namespace neon
