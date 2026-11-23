#include "runtime/service/runtime.hpp"
#include "board-index/fn/edit.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/schema/initial.hpp"
#include "identity/schema/identity.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "location/schema/location.hpp"
#include "item/fn/link.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-step/schema/phase.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/item_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "definition/schema/def_ref.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using neon::kStepMs;
using serakki::identity::Identity;
using serakki::slot::Slot;
using BoardLocation = serakki::board::location::Location;

Slot Runtime::import_item(
    Identity id,
    Identity rev,
    Identity hold,
    DefIdx def_idx,
    BoardLocation loc,
    Slot space_slot,
    bool has_counters,
    serakki::item::runtime::Counters counters,
    bool has_schedule,
    serakki::item::runtime::Deadlines timer_deadlines
) {
    Slot item_slot = kNoSlot;
    if (!items_.free_slots.empty()) {
        item_slot = items_.free_slots.back();
        items_.free_slots.pop_back();
        ++items_.generations[item_slot];
    } else {
        item_slot = static_cast<Slot>(items_.ids.size());
        items_.ids.push_back(0);
        items_.generations.push_back(1);
        items_.revisions.push_back(0);
        items_.definitions.push_back(kNoDef);
        items_.locations.push_back({});
        items_.space_slots.push_back(kNoSlot);
        items_.holds.push_back(0);
        items_.job_slots.push_back(kNoSlot);
        items_.order_keys.push_back(0);
        items_.previous_in_order.push_back(kNoSlot);
        items_.next_in_order.push_back(kNoSlot);
        items_.previous_in_space.push_back(kNoSlot);
        items_.next_in_space.push_back(kNoSlot);
        items_.counter_masks.push_back(0);
        items_.has_counters.push_back(0);
        items_.counter_entries.emplace_back();
        items_.schedule_present.push_back(0);
        items_.timer_dirty.push_back(0);
        items_.deadlines.emplace_back();
    }

    items_.ids[item_slot] = id;
    items_.revisions[item_slot] = rev;
    items_.definitions[item_slot] = def_idx;
    items_.locations[item_slot] = loc;
    items_.space_slots[item_slot] = space_slot;
    items_.holds[item_slot] = hold;
    items_.job_slots[item_slot] = kNoSlot;
    items_.order_keys[item_slot] = next_order_key_++;

    std::uint64_t mask = 0;
    for (const auto &c : counters) {
        if (c.definition_index != kNoDef && c.definition_index < 64) mask |= (std::uint64_t{1} << c.definition_index);
    }
    items_.counter_masks[item_slot] = mask;
    items_.has_counters[item_slot] = has_counters ? 1 : 0;
    items_.counter_entries[item_slot] = std::move(counters);
    items_.schedule_present[item_slot] = has_schedule ? 1 : 0;
    items_.timer_dirty[item_slot] = 0;
    items_.deadlines[item_slot] = std::move(timer_deadlines);

    items_.by_id.insert_or_assign(id, item_slot);
    serakki::item::link(items_, item_slot, items_.tail, kNoSlot);
    if (space_slot != kNoSlot) {
        attach_item_to_space_lists(item_slot, space_slot, spaces_.rows[space_slot].item_tail, kNoSlot);
        serakki::board::index::insert(spaces_, items_, config_.spaces, item_slot);
    }
    inc_pop_counts(space_slot, def_idx);
    ++items_.live_count;
    return item_slot;
}

Slot Runtime::spawn_item(DefIdx def_idx, Slot space_slot, serakki::location::Coordinate x, serakki::location::Coordinate y) {
    const auto &def = config_.items.entries[def_idx];
    const Identity id = next_identity();
    const Identity rev = next_identity();

    serakki::item::runtime::Counters counters;
    const bool has_counters = !def.initial_counters.empty();
    if (has_counters) {
        counters.reserve(static_cast<std::uint32_t>(def.initial_counters.size()));
        for (const auto &initial : def.initial_counters) {
            counters.push_back({initial.counter.uid, initial.counter.idx, initial.state});
        }
    }

    const auto &intervals = def.intervals;
    const bool has_sched = !intervals.authored.empty();
    serakki::item::runtime::Deadlines deadlines;
    if (has_sched) {
        /*
         * Items spawned during Phase 2 (before timer_timeline_ms advances) receive +kStepMs offset
         * so they earn zero retroactive time during this step.
         */
        const std::uint64_t base_timeline =
            header_.step_phase == step::Phase::jobs ? (header_.timer_timeline_ms + kStepMs) : header_.timer_timeline_ms;
        deadlines.resize(static_cast<std::uint32_t>(intervals.by_uid.size()), 0);
        for (std::uint32_t receipt_slot = 0; receipt_slot < intervals.by_uid.size(); ++receipt_slot) {
            const auto &interval = intervals.authored[intervals.by_uid[receipt_slot]];
            deadlines[receipt_slot] = base_timeline + interval.period_ms;
        }
    }

    const BoardLocation loc{{x, y}, spaces_.rows[space_slot].id};
    const Slot item_slot = import_item(
        id, rev, 0, def_idx, loc, space_slot, has_counters, std::move(counters), has_sched, std::move(deadlines)
    );
    if (has_sched) activate_item_timers(item_slot);

    undo::Entry e{};
    e.op = undo::Operation::create_item;
    e.slot = item_slot;
    e.p.snap.idx = undo::kNoSnapshot;
    log_entry(e);
    dirty_ = true;
    return item_slot;
}

undo::ItemSnapshot Runtime::snapshot_item_for_undo(Slot item_slot) const {
    return {
        item_slot,
        items_.ids[item_slot],
        items_.generations[item_slot],
        items_.revisions[item_slot],
        items_.definitions[item_slot],
        items_.locations[item_slot],
        items_.space_slots[item_slot],
        items_.holds[item_slot],
        items_.order_keys[item_slot],
        items_.previous_in_order[item_slot],
        items_.next_in_order[item_slot],
        items_.previous_in_space[item_slot],
        items_.next_in_space[item_slot],
        items_.has_counters[item_slot] != 0,
        items_.counter_entries[item_slot],
        items_.schedule_present[item_slot] != 0,
        items_.deadlines[item_slot],
    };
}

void Runtime::destroy_item_leaf(Slot item_slot, bool defer_free) {
    if (items_.schedule_present[item_slot]) deactivate_item_timers(item_slot);
    serakki::board::index::erase(spaces_, items_, config_.spaces, item_slot);
    dec_pop_counts(items_.space_slots[item_slot], items_.definitions[item_slot]);
    detach_item_from_space_lists(item_slot);
    serakki::item::unlink(items_, item_slot);
    items_.by_id.erase(items_.ids[item_slot]);
    items_.ids[item_slot] = 0;
    items_.holds[item_slot] = 0;
    items_.job_slots[item_slot] = kNoSlot;
    items_.space_slots[item_slot] = kNoSlot;
    items_.counter_masks[item_slot] = 0;
    items_.has_counters[item_slot] = 0;
    items_.counter_entries[item_slot].clear();
    items_.schedule_present[item_slot] = 0;
    items_.deadlines[item_slot].clear();
    --items_.live_count;
    if (journal_.transaction_depth > 0) {
        if (defer_free) items_.deferred_free.push_back(item_slot);
    } else {
        items_.free_slots.push_back(item_slot);
    }
}

void Runtime::restore_item_from_snap(const undo::ItemSnapshot &snapshot) {
    const Slot item_slot = snapshot.slot;
    items_.ids[item_slot] = snapshot.id;
    items_.generations[item_slot] = snapshot.generation;
    items_.revisions[item_slot] = snapshot.revision;
    items_.definitions[item_slot] = snapshot.definition_index;
    items_.locations[item_slot] = snapshot.location;
    items_.space_slots[item_slot] = snapshot.space_slot;
    items_.holds[item_slot] = snapshot.hold;
    items_.job_slots[item_slot] = kNoSlot;
    items_.order_keys[item_slot] = snapshot.order_key;
    items_.has_counters[item_slot] = snapshot.has_counters_field ? 1 : 0;
    items_.counter_entries[item_slot] = snapshot.counters;
    std::uint64_t mask = 0;
    for (const auto &c : snapshot.counters) {
        if (c.definition_index != kNoDef && c.definition_index < 64) mask |= (std::uint64_t{1} << c.definition_index);
    }
    items_.counter_masks[item_slot] = mask;
    items_.schedule_present[item_slot] = snapshot.has_schedule ? 1 : 0;
    items_.deadlines[item_slot] = snapshot.timer_deadlines;

    items_.by_id.insert_or_assign(snapshot.id, item_slot);
    serakki::item::link(items_, item_slot, snapshot.world_prev, snapshot.world_next);
    if (snapshot.space_slot != kNoSlot) {
        attach_item_to_space_lists(item_slot, snapshot.space_slot, snapshot.space_prev, snapshot.space_next);
        serakki::board::index::insert(spaces_, items_, config_.spaces, item_slot);
    }
    inc_pop_counts(snapshot.space_slot, snapshot.definition_index);
    ++items_.live_count;
    if (snapshot.has_schedule) activate_item_timers(item_slot);
}

}
