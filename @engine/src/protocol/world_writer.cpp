#include "protocol/world_writer.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3_writer.hpp"
#include "skb3-atmosphere-transition/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstddef>
#include <cstdint>

namespace neon {

using serakki::runtime::Runtime;
using serakki::slot::Slot;

void write_world_state(Skb3Writer &w, const Runtime &world, bool include_hold) {
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (world.previous_space() ? 1U : 0U) | (world.playlist_uid() ? 2U : 0U) |
        (world.has_atmosphere_map() ? 4U : 0U)
    );
    w.u8(flags);
    w.varint(world.time().milliseconds);
    w.varint(world.current_space());
    if (world.previous_space()) w.varint(world.previous_space());
    if (world.playlist_uid()) w.varint(world.playlist_uid());

    const auto &spaces = world.spaces();
    w.varint(spaces.count());
    for (Slot s = spaces.first(); s != kNoSlot; s = spaces.next(s)) {
        const auto &sp = spaces[s];
        w.varint(sp.id);
        w.varint(sp.owner_id);
        w.varint(sp.creating_def);
        w.varint(world.config().space(sp.active_def).uid);
    }

    const auto &items = world.items();
    w.varint(items.count());
    for (Slot item_slot = items.first(); item_slot != kNoSlot; item_slot = items.next(item_slot)) {
        serakki::skb3::item::state::write(w, world, item_slot, include_hold);
    }

    const auto &jobs = world.jobs();
    w.varint(jobs.count());
    for (Slot job_slot = jobs.first(); job_slot != kNoSlot; job_slot = jobs.next(job_slot)) {
        serakki::skb3::job::state::write(w, world, job_slot);
    }

    if (world.has_atmosphere_map()) {
        std::size_t override_count = 0;
        for (Slot space_slot = spaces.first_override(); space_slot != kNoSlot;
             space_slot = spaces.next_override(space_slot)) {
            ++override_count;
        }
        w.varint(override_count);
        for (Slot space_slot = spaces.first_override(); space_slot != kNoSlot;
             space_slot = spaces.next_override(space_slot)) {
            const auto &space = spaces[space_slot];
            const auto &atmosphere = space.atmosphere;
            w.varint(space.id);
            w.varint(world.config().atmosphere(atmosphere.target_idx).uid);
            const bool has_transition = atmosphere.from_uid != 0;
            w.bool_val(has_transition);
            if (has_transition) {
                serakki::skb3::atmosphere::transition::write(
                    w, {atmosphere.from_uid, atmosphere.duration_ms, atmosphere.elapsed_ms}
                );
            }
        }
    }
}

} // namespace neon
