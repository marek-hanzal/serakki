#include "production/fn/status.hpp"
#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/write.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/schedule.hpp"
#include "job/fn/status.hpp"
#include "job/schema/jobs.hpp"
#include "production-input/fn/inspect.hpp"
#include "production-input/schema/availability.hpp"
#include "production/fn/gate.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace serakki::production::skb3 {

    namespace wire = serakki::skb3;

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;

    void status(
        serakki::skb3::Writer &writer,
        serakki::session::Session &session,
        serakki::identity::Identity owner_id,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &input_scratch
    ) {
        const Slot owner = serakki::item::find(session.items, owner_id);
        if (owner == kNoSlot) {
            throw error::make(
                WireErrorCode::item_not_found,
                {{FailureField::item_id, owner_id}},
                "Production owner is missing."
            );
        }
        const auto &item = session.config->items.entries[session.items.definitions[owner]];
        const Slot active = session.items.job_slots[owner];

        wire::writer::varint(writer, owner_id);
        wire::writer::varint(writer, item.uid);
        serakki::board::location::skb3::write(writer, session.items.locations[owner]);
        wire::writer::varint(writer, active != kNoSlot ? 1U : 0U);
        if (active != kNoSlot) {
            const auto &jb = session.jobs.rows[active];
            const auto &recipe = session.config->recipes.entries[jb.recipe_idx];
            const auto run = serakki::production::gate(session, owner, recipe.run_while_idx, condition_scratch, true);
            const std::uint64_t rem = serakki::job::remaining(session.jobs, session.header.job_timeline_ms, active);
            wire::writer::varint(writer, jb.id);
            wire::writer::varint(writer, recipe.uid);
            wire::writer::varint(writer, jb.duration_ms);
            wire::writer::varint(writer, rem);
            serakki::job::skb3::status(writer, rem, run.active);
            wire::writer::boolean(writer, run.active);
            wire::writer::varint(writer, run.active ? 0U : 1U);
            if (!run.active) {
                serakki::condition::skb3::write(writer, run);
            }
        }

        wire::writer::varint(writer, item.recipes.size());
        for (definition::Index ridx : item.recipes) {
            const auto &line = session.config->recipes.entries[ridx];
            const auto avail = serakki::production::gate(session, owner, line.available_idx, condition_scratch, true);
            const auto run = serakki::production::gate(session, owner, line.run_while_idx, condition_scratch, true);
            const auto inputs = serakki::production::input::inspect(session, owner, line, input_scratch);
            const auto shown = serakki::production::gate(session, owner, line.visible_idx, condition_scratch);
            const auto missing = static_cast<std::size_t>(
                std::ranges::count(inputs, false, &serakki::production::input::Availability::ready)
            );
            const std::size_t rule_cnt = (avail.active ? 0U : 1U) + (run.active ? 0U : 1U);
            const bool enabled = session.items.holds[owner] == 0 && avail.active && run.active;
            const bool allowed = enabled && missing == 0 && active == kNoSlot;

            wire::writer::varint(writer, line.uid);
            const std::uint8_t fl = static_cast<std::uint8_t>(
                (shown.active ? 1U : 0U) | (enabled ? 2U : 0U) | (missing == 0 ? 4U : 0U) | (allowed ? 8U : 0U)
            );
            wire::writer::u8(writer, fl);
            wire::writer::varint(writer, line.runtime_ms);
            wire::writer::varint(writer, inputs.size());
            for (std::size_t i = 0; i < inputs.size(); ++i) {
                wire::writer::varint(writer, i);
                wire::writer::boolean(writer, inputs[i].ready);
                wire::writer::varint(writer, inputs[i].available);
                wire::writer::varint(writer, inputs[i].missing);
            }
            wire::writer::varint(writer, rule_cnt);
            if (!avail.active) {
                serakki::condition::skb3::write(writer, avail);
            }
            if (!run.active) {
                serakki::condition::skb3::write(writer, run);
            }
            wire::writer::varint(writer, rule_cnt + missing + (active != kNoSlot ? 1U : 0U));
            if (!avail.active) {
                wire::writer::u8(writer, 0);
                serakki::condition::skb3::write(writer, avail);
            }
            if (!run.active) {
                wire::writer::u8(writer, 0);
                serakki::condition::skb3::write(writer, run);
            }
            for (std::size_t i = 0; i < inputs.size(); ++i) {
                if (!inputs[i].ready) {
                    wire::writer::u8(writer, 1);
                    wire::writer::varint(writer, i);
                    wire::writer::varint(writer, inputs[i].missing);
                }
            }
            if (active != kNoSlot) {
                wire::writer::u8(writer, 2);
            }
        }
    }

} // namespace serakki::production::skb3
