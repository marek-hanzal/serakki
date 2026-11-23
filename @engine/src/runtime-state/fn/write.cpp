#include "runtime-state/fn/write.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/schema/config.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "atmosphere-state/fn/write.hpp"
#include "item-state/fn/write.hpp"
#include "job-state/fn/write.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space/schema/spaces.hpp"
#include "job/schema/jobs.hpp"
#include "item/schema/items.hpp"
#include "skb3-writer/fn/write.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <cstddef>
#include <cstdint>
#include <vector>

namespace serakki::runtime::state::skb3 {

namespace wire = serakki::skb3;

using serakki::slot::Slot;

void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, bool include_hold) {
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (runtime.previous_space() ? 1U : 0U) | (runtime.playlist_uid() ? 2U : 0U) |
        (runtime.has_atmosphere_map() ? 4U : 0U)
    );
    wire::writer::u8(writer, flags);
    wire::writer::varint(writer, runtime.time().milliseconds);
    wire::writer::varint(writer, runtime.current_space());
    if (runtime.previous_space()) wire::writer::varint(writer, runtime.previous_space());
    if (runtime.playlist_uid()) wire::writer::varint(writer, runtime.playlist_uid());

    const auto &spaces = runtime.spaces();
    wire::writer::varint(writer, spaces.live_count);
    for (Slot space_slot = spaces.head; space_slot != neon::kNoSlot; space_slot = spaces.rows[space_slot].next_space) {
        const auto &space = spaces.rows[space_slot];
        wire::writer::varint(writer, space.id);
        wire::writer::varint(writer, space.owner_id);
        wire::writer::varint(writer, space.creating_def);
        wire::writer::varint(writer, runtime.config().spaces.entries[space.active_def].uid);
    }

    const auto &items = runtime.items();
    wire::writer::varint(writer, items.live_count);
    for (Slot item_slot = items.head; item_slot != neon::kNoSlot; item_slot = items.next_in_order[item_slot]) {
        serakki::item::state::skb3::write(writer, runtime, item_slot, include_hold);
    }

    const auto &jobs = runtime.jobs();
    wire::writer::varint(writer, jobs.live_count);
    for (Slot job_slot = jobs.head; job_slot != neon::kNoSlot; job_slot = jobs.rows[job_slot].next) {
        serakki::job::state::skb3::write(writer, runtime, job_slot);
    }

    if (runtime.has_atmosphere_map()) {
        std::size_t override_count = 0;
        for (Slot space_slot = spaces.atmosphere_head; space_slot != neon::kNoSlot;
             space_slot = spaces.rows[space_slot].atmosphere_next) {
            ++override_count;
        }
        wire::writer::varint(writer, override_count);
        for (Slot space_slot = spaces.atmosphere_head; space_slot != neon::kNoSlot;
             space_slot = spaces.rows[space_slot].atmosphere_next) {
            const auto &space = spaces.rows[space_slot];
            const auto &atmosphere = space.atmosphere;
            wire::writer::varint(writer, space.id);
            wire::writer::varint(writer, runtime.config().atmospheres.entries[atmosphere.target_idx].uid);
            const bool has_transition = atmosphere.from_uid != 0;
            wire::writer::boolean(writer, has_transition);
            if (has_transition) {
                serakki::atmosphere::state::skb3::write(
                    writer, {atmosphere.from_uid, atmosphere.duration_ms, atmosphere.elapsed_ms}
                );
            }
        }
    }
}

}
