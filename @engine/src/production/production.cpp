#include "production/production.hpp"

#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "production-input/fn/allocate.hpp"
#include "production-input/schema/claim.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <stdexcept>
#include <span>
#include <string>
#include <utility>

namespace neon {

using serakki::runtime::Runtime;

using serakki::item::record::ConsumeRecord;
using serakki::job::record::JobRecord;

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
    Runtime &world,
    serakki::record::Records &records,
    Slot owner_slot,
    DefIdx recipe_idx,
    const serakki::condition::Context &gate_context
) {
    const Identity owner_id = owner_slot != kNoSlot ? world.items().id(owner_slot) : 0;
    if (owner_id == 0) {
        throw Failure(
            WireErrorCode::item_not_found,
            {{FailureField::item_id, gate_context.subject_id}},
            "Production owner is missing."
        );
    }
    const DefIdx def_idx = world.items().definition_index(owner_slot);
    const auto &recipe = cfg_.recipe(recipe_idx);
    if (recipe.owner_item != def_idx) {
        throw Failure(
            WireErrorCode::production_line_not_found,
            {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe.uid}},
            "Production recipe is missing."
        );
    }

    auto gates = gate_context;
    gates.author = {cfg_.item(def_idx).uid, def_idx};
    const bool avail =
        recipe.available_idx == kNoDef ||
        serakki::condition::evaluate(recipe.available_idx, gates, condition_scratch_).active;
    const bool run_w =
        recipe.run_while_idx == kNoDef ||
        serakki::condition::evaluate(recipe.run_while_idx, gates, condition_scratch_).active;

    if (world.items().hold(owner_slot) != 0)
        return std::unexpected(StartRefusal{StartBlock::held, owner_id, recipe.uid});
    if (const Slot jslot = world.items().job_slot(owner_slot); jslot != kNoSlot)
        return std::unexpected(StartRefusal{StartBlock::busy, owner_id, recipe.uid, world.jobs()[jslot].id});
    if (!avail)
        return std::unexpected(StartRefusal{StartBlock::available, owner_id, recipe.uid});
    if (!run_w)
        return std::unexpected(StartRefusal{StartBlock::run_while, owner_id, recipe.uid});
    const auto payment = serakki::production::input::allocate(world, owner_slot, recipe, input_scratch_);
    if (!payment)
        return std::unexpected(StartRefusal{StartBlock::shortage, owner_id, recipe.uid, 0, payment.error()});

    const serakki::board::location::Location origin = world.items().location(owner_slot);
    const std::uint32_t prefix = records.reserve();
    const Slot job_slot = world.create_job(owner_slot, recipe_idx);
    const Identity job_id = world.jobs()[job_slot].id;
    pay(world, records, owner_id, *payment);
    if (world.jobs().find(job_id) == kNoSlot)
        throw std::logic_error("Material cleanup destroyed its consumer.");
    records.fill(
        prefix,
        JobRecord{JobRecord::Kind::started, origin.space, job_id, owner_id, cfg_.item(def_idx).uid, recipe.uid}
    );
    return job_slot;
}

std::expected<void, Identity>
ProductionService::cancel(Runtime &world, serakki::record::Records &records, Slot job_slot) {
    const auto &job = world.jobs()[job_slot];
    const Slot owner_slot = job.owner_slot;
    const Identity owner_id = world.items().id(owner_slot);
    if (world.items().hold(owner_slot) != 0) return std::unexpected(owner_id);
    const Identity sp_id = world.items().location(owner_slot).space;
    const Uid def_uid = world.item_uid(owner_slot);
    const Uid recipe_uid = cfg_.recipe(job.recipe_idx).uid;
    const Identity job_id = job.id;
    world.erase_job(job_slot);
    records.append(JobRecord{JobRecord::Kind::cancelled, sp_id, job_id, owner_id, def_uid, recipe_uid});
    return {};
}

void ProductionService::pay(
    Runtime &world,
    serakki::record::Records &records,
    Identity consumer,
    std::span<const serakki::production::input::Claim> claims
) {
    const Uid home_uid = cfg_.start().current_space.uid;
    for (const auto &claim : claims) {
        if (world.items().id(claim.item_slot) != claim.item_id || world.items().hold(claim.item_slot) != 0)
            throw std::logic_error("Admitted material cohort became stale.");
        const serakki::board::location::Location loc = world.items().location(claim.item_slot);
        const Uid def_uid = world.item_uid(claim.item_slot);
        records.append_item_retirement(world.retire_item_tree(claim.item_slot, home_uid));
        records.append(ConsumeRecord{loc.space, claim.item_id, consumer, def_uid, loc});
    }
}

} // namespace neon
