// long-file: 292 lines; cohesive SKB2 serialization of World state, items, jobs, and binary receipt events.
#include "protocol/world_writer.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <stdexcept>
#include <type_traits>
#include <cstddef>
#include <optional>
#include <span>
#include <string_view>
#include <variant>
#include <vector>

namespace neon {

void write_captured_item_bin(Skb2Writer &w, const CapturedItem &v) {
    w.safe_int(v.id);
    w.safe_int(v.revision);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (v.hold ? 1U : 0U) | (v.counters ? 2U : 0U) | (v.schedule ? 4U : 0U)
    );
    w.u8(flags);
    if (v.hold) w.safe_int(v.hold);
    w.u32(v.def_uid);
    w.bin_loc(v.location);
    if (v.counters) {
        w.u32(static_cast<std::uint32_t>(v.counters->size()));
        for (const auto &c : *v.counters) {
            w.u32(c.uid);
            w.bin_counter(c.state);
        }
    }
    if (v.schedule) {
        w.u32(static_cast<std::uint32_t>(v.schedule->size()));
        for (const auto &sc : *v.schedule) {
            w.u32(sc.uid);
            w.safe_int(sc.remaining_ms);
        }
    }
}

void write_captured_item_val(Skb2Writer &w, const CapturedItem &v) {
    const std::size_t n = 4U + (v.hold ? 1U : 0U) + (v.counters ? 1U : 0U) + (v.schedule ? 1U : 0U);
    w.object(n);
    w.field("id", v.id);
    w.field("revision", v.revision);
    if (v.hold) w.field("itemHoldId", v.hold);
    w.field("itemUid", v.def_uid);
    w.key("location");
    w.val_loc(v.location);
    if (v.counters) {
        w.key("counters");
        w.object(v.counters->size());
        for (const auto &c : *v.counters) {
            w.num_key(c.uid);
            w.val_counter(c.state);
        }
    }
    if (v.schedule) {
        w.key("schedule");
        w.object(v.schedule->size());
        for (const auto &sc : *v.schedule) {
            w.num_key(sc.uid);
            w.object(1);
            w.field("remainingMs", sc.remaining_ms);
        }
    }
}

void write_live_item_val(Skb2Writer &w, const World &world, Slot s, bool include_hold) {
    const Identity hold = include_hold ? world.item_hold(s) : 0;
    const bool has_c = world.item_has_counters_field(s);
    const bool has_sc = world.item_has_schedule(s);
    const std::size_t n = 4U + (hold ? 1U : 0U) + (has_c ? 1U : 0U) + (has_sc ? 1U : 0U);
    w.object(n);
    w.field("id", world.item_id(s));
    w.field("revision", world.item_rev(s));
    if (hold) w.field("itemHoldId", hold);
    w.field("itemUid", world.item_uid(s));
    w.key("location");
    w.val_loc(world.item_loc(s));
    if (has_c) {
        const auto cs = world.item_counters(s);
        w.key("counters");
        w.object(cs.size());
        for (const auto &c : cs) {
            w.num_key(c.uid);
            w.val_counter(c.state);
        }
    }
    if (has_sc) {
        const auto &def = world.config().item(world.item_def(s));
        w.key("schedule");
        w.object(def.interval_receipts.size());
        for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
            const auto &iv = (*def.intervals)[def.interval_receipts[rslot]];
            w.num_key(*iv.uid);
            w.object(1);
            w.field("remainingMs", world.item_timer_remaining(s, rslot));
        }
    }
}

void write_job_val(Skb2Writer &w, Identity id, Identity owner, DefUid recipe, std::uint64_t dur, std::uint64_t rem) {
    w.object(5);
    w.field("id", id);
    w.field("ownerItemId", owner);
    w.field("productionUid", recipe);
    w.field("durationMs", dur);
    w.field("remainingMs", rem);
}

void write_job_val(Skb2Writer &w, const World &world, Slot job_slot) {
    const auto &j = world.job(job_slot);
    write_job_val(w, j.id, j.owner_id, j.recipe_uid, j.duration_ms, world.job_remaining_ms(job_slot));
}

void write_world_state(Skb2Writer &w, const World &world, bool include_hold) {
    const std::size_t fields = 7U + (world.previous_space() ? 1U : 0U) +
                               (world.playlist_uid() ? 1U : 0U) +
                               (world.has_atmosphere_map() ? 1U : 0U);
    w.object(fields);
    w.field("time", world.time().minutes());
    w.field("entrySeen", world.entry_seen());
    w.key("cheats");
    w.object(2);
    w.field("everEnabled", world.cheats_ever_enabled());
    w.field("speedUpGameplay", world.speed_up());
    w.field("currentSpace", world.current_space());
    if (world.previous_space()) w.field("previousSpace", world.previous_space());
    if (world.playlist_uid()) w.field("currentPlaylistUid", world.playlist_uid());

    w.key("spaces");
    w.array(world.space_count());
    for (Slot s = world.first_space(); s != kNoSlot; s = world.next_space(s)) {
        const auto &sp = world.space(s);
        w.object(4);
        w.field("id", sp.id);
        w.field("ownerId", sp.owner_id);
        w.field("creatingDef", sp.creating_def);
        w.field("activeDef", world.config().space(sp.active_def).uid);
    }

    w.key("items");
    w.array(world.item_count());
    for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) {
        write_live_item_val(w, world, s, include_hold);
    }

    w.key("jobs");
    w.array(world.job_count());
    for (Slot s = world.first_job(); s != kNoSlot; s = world.next_job(s)) {
        write_job_val(w, world, s);
    }

    if (world.has_atmosphere_map()) {
        std::size_t count = 0;
        for (Slot s = world.first_atmo_space(); s != kNoSlot; s = world.next_atmo_space(s)) ++count;
        w.key("atmosphereBySpace");
        w.object(count);
        for (Slot s = world.first_atmo_space(); s != kNoSlot; s = world.next_atmo_space(s)) {
            const auto &sp = world.space(s);
            w.num_key(sp.id);
            const bool has_tr = sp.atmo.from_uid != 0;
            w.object(has_tr ? 2U : 1U);
            w.field("atmosphereUid", world.config().atmosphere(sp.atmo.target_idx).uid);
            if (has_tr) {
                w.key("transition");
                w.object(3);
                w.field("fromAtmosphereUid", sp.atmo.from_uid);
                w.field("duration", sp.atmo.duration);
                w.field("elapsed", sp.atmo.elapsed);
            }
        }
    }
}

void write_receipt_event(Skb2Writer &w, const Receipt &r, const ReceiptArena &arena) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, std::monostate>) {
                throw std::logic_error("Unfilled receipt in event stream.");
            } else if constexpr (std::is_same_v<T, WorkReceipt>) {
                switch (e.kind) {
                case WorkEventKind::started:
                    w.u8(static_cast<std::uint8_t>(skb2::EventTag::job_started));
                    break;
                case WorkEventKind::completed:
                    w.u8(static_cast<std::uint8_t>(skb2::EventTag::job_completed));
                    break;
                case WorkEventKind::owner_removed:
                case WorkEventKind::cancelled:
                    w.u8(static_cast<std::uint8_t>(skb2::EventTag::job_aborted));
                    break;
                }
                w.safe_int(e.space);
                w.safe_int(e.job);
                w.safe_int(e.owner);
                w.u32(e.item_uid);
                w.u32(e.recipe_uid);
                if (e.kind == WorkEventKind::owner_removed || e.kind == WorkEventKind::cancelled)
                    w.u8(e.kind == WorkEventKind::cancelled ? 1U : 0U);
            } else if constexpr (std::is_same_v<T, ResetReceipt>) {
                const auto tag = e.initialization ? skb2::EventTag::space_init : skb2::EventTag::space_reset;
                w.u8(static_cast<std::uint8_t>(tag));
                w.safe_int(e.space);
                w.u32(e.space_uid);
            } else if constexpr (std::is_same_v<T, MoveReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_moved));
                w.safe_int(e.item);
                w.u32(e.item_uid);
                w.bin_loc(e.previous);
                w.bin_loc(e.location);
            } else if constexpr (std::is_same_v<T, PlaceReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_placed));
                w.safe_int(e.item);
                w.u32(e.item_uid);
                w.bin_loc(e.previous);
                w.bin_loc(e.location);
                w.safe_int(e.origin);
            } else if constexpr (std::is_same_v<T, SwapReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_swapped));
                w.safe_int(e.source);
                w.u32(e.source_uid);
                w.safe_int(e.target);
                w.u32(e.target_uid);
                w.bin_loc(e.source_loc);
                w.bin_loc(e.target_loc);
            } else if constexpr (std::is_same_v<T, InteractionReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_interacted));
                w.safe_int(e.space);
                w.safe_int(e.source);
                w.u32(e.source_uid);
                w.safe_int(e.target);
                w.u32(e.target_uid);
                w.u32(e.rule_uid);
                const std::uint8_t flags = static_cast<std::uint8_t>(
                    (e.receive ? 1U : 0U) | (e.via_move ? 2U : 0U) | (e.target_loc.space ? 4U : 0U)
                );
                w.u8(flags);
                if (e.target_loc.space) w.bin_loc(e.target_loc);
            } else if constexpr (std::is_same_v<T, DisappearReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_disappeared));
                w.safe_int(e.location.space);
                w.safe_int(e.item);
                w.u32(e.item_uid);
                w.bin_loc(e.location);
            } else if constexpr (std::is_same_v<T, CounterReceiptEv>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::counter_changed));
                w.safe_int(e.item);
                w.u32(e.item_uid);
                w.u32(e.counter_uid);
                w.bin_counter(e.previous);
                w.bin_counter(e.state);
            } else if constexpr (std::is_same_v<T, RemoveReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_removed));
                write_captured_item_bin(w, arena.capture(e.capture));
            } else if constexpr (std::is_same_v<T, SpawnReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_spawned));
                w.safe_int(e.item);
                w.u32(e.item_uid);
                w.safe_int(e.origin);
                w.bin_loc(e.location);
            } else if constexpr (std::is_same_v<T, ConsumeReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::item_consumed));
                w.safe_int(e.space);
                w.safe_int(e.source);
                w.safe_int(e.consumer);
                w.u32(e.item_uid);
                w.bin_loc(e.location);
            } else if constexpr (std::is_same_v<T, NavReceipt>) {
                w.u8(static_cast<std::uint8_t>(skb2::EventTag::current_space_changed));
                w.safe_int(e.previous);
                w.safe_int(e.current);
                w.u8(e.destroyed_def ? 1U : 0U);
                if (e.destroyed_def) w.u32(e.destroyed_def);
            }
        },
        r
    );
}

} // namespace neon
