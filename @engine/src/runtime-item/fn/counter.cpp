#include "runtime/service/runtime.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/counter.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-undo/schema/counter_snapshot.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::CounterVal;
using neon::DefIdx;
using neon::kNoDef;
using serakki::counter::state::CounterState;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::uid::Uid;

bool Runtime::has_counter(Slot item_slot, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return false;
    if (counter_idx < 64) return (items_.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) != 0;
    for (const auto &counter : items_.counter_entries[item_slot]) {
        if (counter.definition_index == counter_idx) return true;
    }
    return false;
}

std::optional<CounterVal> Runtime::counter_value(Slot item_slot, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (items_.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    for (const auto &counter : items_.counter_entries[item_slot]) {
        if (counter.definition_index == counter_idx) return counter.state.value;
    }
    return {};
}

std::optional<CounterState> Runtime::counter_state(Slot item_slot, DefIdx counter_idx) const noexcept {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (items_.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    for (const auto &counter : items_.counter_entries[item_slot]) {
        if (counter.definition_index == counter_idx) return counter.state;
    }
    return {};
}

std::optional<std::pair<CounterState, CounterState>>
Runtime::apply_counter_delta(Slot item_slot, DefIdx counter_idx, CounterVal delta) {
    if (counter_idx == kNoDef) return {};
    if (counter_idx < 64 && (items_.counter_masks[item_slot] & (std::uint64_t{1} << counter_idx)) == 0)
        return {};
    auto &counters = items_.counter_entries[item_slot];
    const std::uint32_t count = counters.size();
    serakki::counter::runtime::CounterRuntime *entries = counters.data();
    for (std::uint32_t counter_index = 0; counter_index < count; ++counter_index) {
        if (entries[counter_index].definition_index == counter_idx) {
            const CounterState before = entries[counter_index].state;
            CounterState after = before;
            after.value = before.bounds.apply(before.value, delta);
            if (after == before) return std::pair{before, after};
            const bool record_undo = journal_.transaction_depth > 0 && !journal_.applying;
            const auto index = record_undo ? undo::Entry::checked_index(counter_index) : std::uint16_t{0};
            const Identity revision = next_identity();
            if (record_undo) {
                journal_.entries.push_back({
                    .op = undo::Operation::item_counter_set,
                    .flags = 1U,
                    .aux16 = index,
                    .slot = item_slot,
                    .p = {before, items_.revisions[item_slot]},
                });
            }
            entries[counter_index].state = after;
            items_.revisions[item_slot] = revision;
            dirty_ = true;
            return std::pair{before, after};
        }
    }
    return {};
}

void Runtime::set_or_add_counter(Slot item_slot, Uid uid, DefIdx counter_idx, CounterState state) {
    auto &counters = items_.counter_entries[item_slot];
    std::uint32_t position = 0;
    while (position < counters.size() && counters[position].uid < uid) ++position;
    if (position < counters.size() && counters[position].uid == uid) {
        if (counters[position].state == state) return;
        if (journal_.transaction_depth > 0 && !journal_.applying) {
            journal_.entries.push_back({
                .op = undo::Operation::item_counter_set,
                .aux16 = undo::Entry::checked_index(position),
                .slot = item_slot,
                .p = {counters[position].state, 0},
            });
        }
        counters[position].state = state;
        dirty_ = true;
        return;
    }
    const bool old_has = items_.has_counters[item_slot] != 0;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_counter_add;
        entry.aux16 = undo::Entry::checked_index(position);
        entry.slot = item_slot;
        entry.p.snap.idx = static_cast<undo::SnapshotIndex>(journal_.counter_adds.size());
        journal_.counter_adds.push_back({uid, counter_idx, state, false, old_has});
        journal_.entries.push_back(entry);
    }
    counters.insert_at(position, serakki::counter::runtime::CounterRuntime{uid, counter_idx, state});
    if (counter_idx != kNoDef && counter_idx < 64)
        items_.counter_masks[item_slot] |= (std::uint64_t{1} << counter_idx);
    items_.has_counters[item_slot] = 1;
    dirty_ = true;
}

}
