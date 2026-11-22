// long-file: 300 lines; World state and command events use the same SKB3 payload writers for Items, Counters and locations.
#include "protocol/world_writer.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_writer.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstddef>
#include <optional>
#include <span>
#include <stdexcept>
#include <type_traits>
#include <variant>
#include <vector>

namespace neon {

using serakki::runtime::Runtime;

using serakki::counter::record::CounterChangeRecord;
using serakki::item::record::ConsumeRecord;
using serakki::item::record::DisappearRecord;
using serakki::item::record::InteractionRecord;
using serakki::item::record::MoveRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::RemoveRecord;
using serakki::item::record::SpawnRecord;
using serakki::item::record::SwapRecord;
using serakki::job::record::JobRecord;
using serakki::space::record::NavigationRecord;
using serakki::space::record::ResetRecord;

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;

void write_item_state(Skb3Writer &writer, const serakki::item::state::ItemState &item) {
    writer.varint(item.id);
    writer.varint(item.revision);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (item.hold ? 1U : 0U) | (item.counters ? 2U : 0U) | (item.schedule ? 4U : 0U)
    );
    writer.u8(flags);
    if (item.hold) writer.varint(item.hold);
    writer.varint(item.def_uid);
    writer.write_loc(item.location);
    if (item.counters) {
        writer.varint(item.counters->size());
        for (const auto &counter : *item.counters) {
            writer.varint(counter.uid);
            writer.write_counter(counter.state);
        }
    }
    if (item.schedule) {
        writer.varint(item.schedule->size());
        for (const auto &interval : *item.schedule) {
            writer.varint(interval.uid);
            writer.varint(interval.remaining_ms);
        }
    }
}

void write_live_item(Skb3Writer &w, const Runtime &world, Slot s, bool include_hold) {
    const auto &items = world.items();
    const Identity hold = include_hold ? items.hold(s) : 0;
    const bool has_c = items.has_counters_field(s);
    const bool has_sc = items.has_schedule(s);
    w.varint(items.id(s));
    w.varint(items.revision(s));
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (hold ? 1U : 0U) | (has_c ? 2U : 0U) | (has_sc ? 4U : 0U)
    );
    w.u8(flags);
    if (hold) w.varint(hold);
    w.varint(world.item_uid(s));
    w.write_loc(items.location(s));
    if (has_c) {
        const auto cs = items.counters(s);
        w.varint(cs.size());
        for (const auto &c : cs) {
            w.varint(c.uid);
            w.write_counter(c.state);
        }
    }
    if (has_sc) {
        const auto &def = world.config().item(items.definition_index(s));
        w.varint(def.interval_receipts.size());
        for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
            const auto &iv = def.intervals[def.interval_receipts[rslot]];
            w.varint(iv.uid);
            w.varint(world.item_timer_remaining(s, rslot));
        }
    }
}

void write_job(Skb3Writer &w, Identity id, Identity owner, Uid recipe, std::uint64_t dur, std::uint64_t rem) {
    w.varint(id);
    w.varint(owner);
    w.varint(recipe);
    w.varint(dur);
    w.varint(rem);
}

void write_job(Skb3Writer &w, const Runtime &world, Slot job_slot) {
    const auto &j = world.jobs()[job_slot];
    const Uid recipe_uid = world.config().recipe(j.recipe_idx).uid;
    write_job(w, j.id, world.items().id(j.owner_slot), recipe_uid, j.duration_ms, world.job_remaining_ms(job_slot));
}

void write_atmosphere_transition(
    Skb3Writer &w, const serakki::atmosphere::state::AtmosphereTransitionState &transition
) {
    w.varint(transition.from_uid);
    w.varint(transition.duration_ms);
    w.varint(transition.elapsed_ms);
}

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
        write_live_item(w, world, item_slot, include_hold);
    }

    const auto &jobs = world.jobs();
    w.varint(jobs.count());
    for (Slot s = jobs.first(); s != kNoSlot; s = jobs.next(s)) {
        write_job(w, world, s);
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
                write_atmosphere_transition(w, {atmosphere.from_uid, atmosphere.duration_ms, atmosphere.elapsed_ms});
            }
        }
    }
}

void write_event(Skb3Writer &w, const serakki::record::Record &record, const serakki::record::Records &records) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, std::monostate>) {
                throw std::logic_error("Unfilled record in event stream.");
            } else if constexpr (std::is_same_v<T, JobRecord>) {
                switch (e.kind) {
                case JobRecord::Kind::started:
                    w.u8(static_cast<std::uint8_t>(skb3::EventTag::job_started));
                    break;
                case JobRecord::Kind::completed:
                    w.u8(static_cast<std::uint8_t>(skb3::EventTag::job_completed));
                    break;
                case JobRecord::Kind::owner_removed:
                case JobRecord::Kind::cancelled:
                    w.u8(static_cast<std::uint8_t>(skb3::EventTag::job_aborted));
                    break;
                }
                w.varint(e.space);
                w.varint(e.job);
                w.varint(e.owner);
                w.varint(e.item_uid);
                w.varint(e.recipe_uid);
                if (e.kind == JobRecord::Kind::owner_removed || e.kind == JobRecord::Kind::cancelled)
                    w.u8(e.kind == JobRecord::Kind::cancelled ? 1U : 0U);
            } else if constexpr (std::is_same_v<T, ResetRecord>) {
                const auto tag = e.initialization ? skb3::EventTag::space_init : skb3::EventTag::space_reset;
                w.u8(static_cast<std::uint8_t>(tag));
                w.varint(e.space);
                w.varint(e.space_uid);
            } else if constexpr (std::is_same_v<T, MoveRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_moved));
                w.varint(e.item);
                w.varint(e.item_uid);
                w.write_loc(e.previous);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, PlaceRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_placed));
                w.varint(e.item);
                w.varint(e.item_uid);
                w.write_loc(e.previous);
                w.write_loc(e.location);
                w.varint(e.origin);
            } else if constexpr (std::is_same_v<T, SwapRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_swapped));
                w.varint(e.source);
                w.varint(e.source_uid);
                w.varint(e.target);
                w.varint(e.target_uid);
                w.write_loc(e.source_loc);
                w.write_loc(e.target_loc);
            } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_interacted));
                w.varint(e.space);
                w.varint(e.source);
                w.varint(e.source_uid);
                w.varint(e.target);
                w.varint(e.target_uid);
                w.varint(e.rule_uid);
                const std::uint8_t flags = static_cast<std::uint8_t>(
                    (e.receive ? 1U : 0U) | (e.via_move ? 2U : 0U) | (e.target_loc.space ? 4U : 0U)
                );
                w.u8(flags);
                if (e.target_loc.space) w.write_loc(e.target_loc);
            } else if constexpr (std::is_same_v<T, DisappearRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_disappeared));
                w.varint(e.location.space);
                w.varint(e.item);
                w.varint(e.item_uid);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, CounterChangeRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::counter_changed));
                w.varint(e.item);
                w.varint(e.item_uid);
                w.varint(e.counter_uid);
                w.write_counter(e.previous);
                w.write_counter(e.state);
            } else if constexpr (std::is_same_v<T, RemoveRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_removed));
                write_item_state(w, records.capture(e.capture));
            } else if constexpr (std::is_same_v<T, SpawnRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_spawned));
                w.varint(e.item);
                w.varint(e.item_uid);
                w.varint(e.origin);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, ConsumeRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::item_consumed));
                w.varint(e.space);
                w.varint(e.source);
                w.varint(e.consumer);
                w.varint(e.item_uid);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                w.u8(static_cast<std::uint8_t>(skb3::EventTag::current_space_changed));
                w.varint(e.previous);
                w.varint(e.current);
                w.bool_val(e.destroyed_def != 0);
                if (e.destroyed_def != 0) w.varint(e.destroyed_def);
            }
        },
        record
    );
}

} // namespace neon
