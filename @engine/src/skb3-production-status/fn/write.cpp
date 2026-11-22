#include "skb3-production-status/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "production/material_allocator.hpp"
#include "projection/projection.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "skb3-job-status/fn/write.hpp"
#include "skb3-witness/fn/write.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <vector>
#include <string>

namespace serakki::skb3::production::status {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

using neon::DefIdx;
using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;

void write(
    Writer &writer,
    serakki::runtime::Runtime &world,
    serakki::identity::Identity owner_id,
    neon::ProjectionService &projection,
    neon::MaterialAllocator &allocator
) {
    const Slot owner = world.items().find(owner_id);
    if (owner == kNoSlot) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Production owner is missing.");
    }
    const auto &item = world.config().item(world.items().definition_index(owner));
    const Slot active = world.items().job_slot(owner);

    writer.varint(owner_id);
    writer.varint(item.uid);
    writer.write_loc(world.items().location(owner));
    writer.varint(active != kNoSlot ? 1U : 0U);
    if (active != kNoSlot) {
        const auto &jb = world.jobs()[active];
        const auto &recipe = world.config().recipe(jb.recipe_idx);
        const auto run = projection.eval_recipe_gate(world, owner, recipe.run_while_idx, true);
        const std::uint64_t rem = world.job_remaining_ms(active);
        writer.varint(jb.id);
        writer.varint(recipe.uid);
        writer.varint(jb.duration_ms);
        writer.varint(rem);
        serakki::skb3::job::status::write(writer, rem, run.active);
        writer.bool_val(run.active);
        writer.varint(run.active ? 0U : 1U);
        if (!run.active) serakki::skb3::witness::write(writer, run);
    }

    writer.varint(item.recipes.size());
    for (DefIdx ridx : item.recipes) {
        const auto &line = world.config().recipe(ridx);
        const auto avail = projection.eval_recipe_gate(world, owner, line.available_idx, true);
        const auto run = projection.eval_recipe_gate(world, owner, line.run_while_idx, true);
        const auto inputs = allocator.inspect(world, owner, line);
        const auto shown = projection.eval_recipe_gate(world, owner, line.visible_idx, false);
        const auto missing = static_cast<std::size_t>(
            std::ranges::count(inputs, false, &neon::MaterialAllocator::Availability::ready)
        );
        const std::size_t rule_cnt = (avail.active ? 0U : 1U) + (run.active ? 0U : 1U);
        const bool enabled = world.items().hold(owner) == 0 && avail.active && run.active;
        const bool allowed = enabled && missing == 0 && active == kNoSlot;

        writer.varint(line.uid);
        const std::uint8_t fl = static_cast<std::uint8_t>(
            (shown.active ? 1U : 0U) | (enabled ? 2U : 0U) | (missing == 0 ? 4U : 0U) | (allowed ? 8U : 0U)
        );
        writer.u8(fl);
        writer.varint(line.runtime_ms);
        writer.varint(inputs.size());
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            writer.varint(i);
            writer.bool_val(inputs[i].ready);
            writer.varint(inputs[i].available);
            writer.varint(inputs[i].missing);
        }
        writer.varint(rule_cnt);
        if (!avail.active) serakki::skb3::witness::write(writer, avail);
        if (!run.active) serakki::skb3::witness::write(writer, run);
        writer.varint(rule_cnt + missing + (active != kNoSlot ? 1U : 0U));
        if (!avail.active) {
            writer.u8(0);
            serakki::skb3::witness::write(writer, avail);
        }
        if (!run.active) {
            writer.u8(0);
            serakki::skb3::witness::write(writer, run);
        }
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            if (!inputs[i].ready) {
                writer.u8(1);
                writer.varint(i);
                writer.varint(inputs[i].missing);
            }
        }
        if (active != kNoSlot) writer.u8(2);
    }
}

}
