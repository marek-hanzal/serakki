#include "skb3-production-status/fn/write.hpp"

#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "production-input/fn/inspect.hpp"
#include "condition/schema/result.hpp"
#include "production-input/schema/availability.hpp"
#include "production/fn/gate.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "skb3-job-status/fn/write.hpp"
#include "skb3-witness/fn/write.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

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
    serakki::condition::Scratch &condition_scratch,
    serakki::production::input::Scratch &input_scratch
) {
    const Slot owner = world.items().find(owner_id);
    if (owner == kNoSlot) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Production owner is missing.");
    }
    const auto &item = world.config().item(world.items().definition_index(owner));
    const Slot active = world.items().job_slot(owner);

    writer::varint(writer, owner_id);
    writer::varint(writer, item.uid);
    location::write(writer, world.items().location(owner));
    writer::varint(writer, active != kNoSlot ? 1U : 0U);
    if (active != kNoSlot) {
        const auto &jb = world.jobs()[active];
        const auto &recipe = world.config().recipe(jb.recipe_idx);
        const auto run = serakki::production::gate(world, owner, recipe.run_while_idx, condition_scratch, true);
        const std::uint64_t rem = world.job_remaining_ms(active);
        writer::varint(writer, jb.id);
        writer::varint(writer, recipe.uid);
        writer::varint(writer, jb.duration_ms);
        writer::varint(writer, rem);
        serakki::skb3::job::status::write(writer, rem, run.active);
        writer::boolean(writer, run.active);
        writer::varint(writer, run.active ? 0U : 1U);
        if (!run.active) serakki::skb3::witness::write(writer, run);
    }

    writer::varint(writer, item.recipes.size());
    for (DefIdx ridx : item.recipes) {
        const auto &line = world.config().recipe(ridx);
        const auto avail = serakki::production::gate(world, owner, line.available_idx, condition_scratch, true);
        const auto run = serakki::production::gate(world, owner, line.run_while_idx, condition_scratch, true);
        const auto inputs = serakki::production::input::inspect(world, owner, line, input_scratch);
        const auto shown = serakki::production::gate(world, owner, line.visible_idx, condition_scratch);
        const auto missing = static_cast<std::size_t>(
            std::ranges::count(inputs, false, &serakki::production::input::Availability::ready)
        );
        const std::size_t rule_cnt = (avail.active ? 0U : 1U) + (run.active ? 0U : 1U);
        const bool enabled = world.items().hold(owner) == 0 && avail.active && run.active;
        const bool allowed = enabled && missing == 0 && active == kNoSlot;

        writer::varint(writer, line.uid);
        const std::uint8_t fl = static_cast<std::uint8_t>(
            (shown.active ? 1U : 0U) | (enabled ? 2U : 0U) | (missing == 0 ? 4U : 0U) | (allowed ? 8U : 0U)
        );
        writer::u8(writer, fl);
        writer::varint(writer, line.runtime_ms);
        writer::varint(writer, inputs.size());
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            writer::varint(writer, i);
            writer::boolean(writer, inputs[i].ready);
            writer::varint(writer, inputs[i].available);
            writer::varint(writer, inputs[i].missing);
        }
        writer::varint(writer, rule_cnt);
        if (!avail.active) serakki::skb3::witness::write(writer, avail);
        if (!run.active) serakki::skb3::witness::write(writer, run);
        writer::varint(writer, rule_cnt + missing + (active != kNoSlot ? 1U : 0U));
        if (!avail.active) {
            writer::u8(writer, 0);
            serakki::skb3::witness::write(writer, avail);
        }
        if (!run.active) {
            writer::u8(writer, 0);
            serakki::skb3::witness::write(writer, run);
        }
        for (std::size_t i = 0; i < inputs.size(); ++i) {
            if (!inputs[i].ready) {
                writer::u8(writer, 1);
                writer::varint(writer, i);
                writer::varint(writer, inputs[i].missing);
            }
        }
        if (active != kNoSlot) writer::u8(writer, 2);
    }
}

}
