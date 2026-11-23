#include "skb3-state/fn/write.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "skb3-atmosphere-transition/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstddef>
#include <cstdint>

namespace serakki::skb3::state {

using serakki::slot::Slot;

void write(Writer &writer, const serakki::runtime::Runtime &runtime, bool include_hold) {
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (runtime.previous_space() ? 1U : 0U) | (runtime.playlist_uid() ? 2U : 0U) |
        (runtime.has_atmosphere_map() ? 4U : 0U)
    );
    writer::u8(writer, flags);
    writer::varint(writer, runtime.time().milliseconds);
    writer::varint(writer, runtime.current_space());
    if (runtime.previous_space()) writer::varint(writer, runtime.previous_space());
    if (runtime.playlist_uid()) writer::varint(writer, runtime.playlist_uid());

    const auto &spaces = runtime.spaces();
    writer::varint(writer, spaces.count());
    for (Slot space_slot = spaces.first(); space_slot != neon::kNoSlot; space_slot = spaces.next(space_slot)) {
        const auto &space = spaces[space_slot];
        writer::varint(writer, space.id);
        writer::varint(writer, space.owner_id);
        writer::varint(writer, space.creating_def);
        writer::varint(writer, runtime.config().space(space.active_def).uid);
    }

    const auto &items = runtime.items();
    writer::varint(writer, items.count());
    for (Slot item_slot = items.first(); item_slot != neon::kNoSlot; item_slot = items.next(item_slot)) {
        serakki::skb3::item::state::write(writer, runtime, item_slot, include_hold);
    }

    const auto &jobs = runtime.jobs();
    writer::varint(writer, jobs.count());
    for (Slot job_slot = jobs.first(); job_slot != neon::kNoSlot; job_slot = jobs.next(job_slot)) {
        serakki::skb3::job::state::write(writer, runtime, job_slot);
    }

    if (runtime.has_atmosphere_map()) {
        std::size_t override_count = 0;
        for (Slot space_slot = spaces.first_override(); space_slot != neon::kNoSlot;
             space_slot = spaces.next_override(space_slot)) {
            ++override_count;
        }
        writer::varint(writer, override_count);
        for (Slot space_slot = spaces.first_override(); space_slot != neon::kNoSlot;
             space_slot = spaces.next_override(space_slot)) {
            const auto &space = spaces[space_slot];
            const auto &atmosphere = space.atmosphere;
            writer::varint(writer, space.id);
            writer::varint(writer, runtime.config().atmosphere(atmosphere.target_idx).uid);
            const bool has_transition = atmosphere.from_uid != 0;
            writer::boolean(writer, has_transition);
            if (has_transition) {
                serakki::skb3::atmosphere::transition::write(
                    writer, {atmosphere.from_uid, atmosphere.duration_ms, atmosphere.elapsed_ms}
                );
            }
        }
    }
}

}
