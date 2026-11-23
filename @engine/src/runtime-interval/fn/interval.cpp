#include "runtime/service/runtime.hpp"
#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "kernel/small_vec.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "kernel/types.hpp"
#include "runtime-interval/schema/receipt_index.hpp"
#include "runtime-interval/schema/schedule.hpp"
#include "item-handle/fn/capture.hpp"
#include "item/schema/items.hpp"
#include "runtime-step/schema/phase.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <string>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::Failure;
using neon::WireErrorCode;
using neon::kStepMs;
using serakki::identity::Identity;
using serakki::item::handle::ItemHandle;
using serakki::slot::Slot;

serakki::time::Milliseconds Runtime::item_timer_remaining(Slot item_slot, interval::ReceiptIndex receipt_slot) const noexcept {
    const std::uint64_t deadline = items_.deadlines[item_slot][receipt_slot];
    std::uint64_t reference_time = header_.timer_timeline_ms;
    if (header_.step_phase == step::Phase::jobs && items_.ids[item_slot] > header_.step_cutoff) {
        reference_time = header_.timer_timeline_ms + kStepMs;
    } else if (header_.step_phase == step::Phase::intervals && items_.ids[item_slot] <= header_.step_cutoff &&
               items_.ids[item_slot] > header_.timer_frontier) {
        reference_time = header_.timer_timeline_ms - kStepMs;
    }
    return deadline > reference_time ? (deadline - reference_time) : 0;
}

void Runtime::activate_item_timers(Slot item_slot) {
    if (!items_.schedule_present[item_slot]) return;
    const auto &deadlines = items_.deadlines[item_slot];
    if (deadlines.empty()) return;
    serakki::time::Milliseconds earliest = deadlines[0];
    for (std::size_t i = 1; i < deadlines.size(); ++i) {
        if (deadlines[i] < earliest) earliest = deadlines[i];
    }
    timing::wheel::insert(intervals_.wheel, item_slot, earliest);
}

void Runtime::deactivate_item_timers(Slot item_slot) {
    timing::wheel::erase(intervals_.wheel, item_slot);
}

void Runtime::collect_due_timer_owners(Identity cutoff, std::vector<ItemHandle> &owners) {
    owners.clear();
    timing::wheel::collect(intervals_.wheel, header_.timer_timeline_ms, scratch_wheel_);
    for (Slot slot : scratch_wheel_) {
        const Identity id = items_.ids[slot];
        if (id != 0 && id <= cutoff) owners.push_back(serakki::item::handle::capture(items_, slot));
    }
    std::ranges::sort(owners, {}, [this](ItemHandle handle) { return items_.ids[handle.slot]; });
}

/*
 * The caller's Savepoint rolls back credited deadlines if a later Interval phase is invalid.
 */
void Runtime::credit_timer_owner(Slot item_slot, std::vector<DefIdx> &due_definitions) {
    due_definitions.clear();
    const auto &intervals = config_.items.entries[items_.definitions[item_slot]].intervals.authored;
    const std::uint64_t timeline = header_.timer_timeline_ms;
    const std::uint64_t previous_timeline = timeline - kStepMs;
    auto &deadlines = items_.deadlines[item_slot];
    const bool record_undo = journal_.transaction_depth > 0 && !journal_.applying;
    serakki::time::Milliseconds earliest = std::numeric_limits<std::uint64_t>::max();
    for (std::uint32_t index = 0; index < intervals.size(); ++index) {
        const auto &interval = intervals[index];
        auto &deadline = deadlines[interval.receipt_slot];
        const std::uint64_t previous_remaining = deadline > previous_timeline ? deadline - previous_timeline : 0;
        if (previous_remaining == 0 || previous_remaining > interval.period_ms)
            throw Failure(WireErrorCode::invalid_runtime, "Interval phase is invalid.");
        if (deadline <= timeline) {
            due_definitions.push_back(index);
            if (record_undo) {
                undo::Entry entry{};
                entry.op = undo::Operation::item_timer_set;
                entry.aux16 = interval.receipt_slot;
                entry.slot = item_slot;
                entry.p.u64.a = deadline;
                journal_.entries.push_back(entry);
            }
            deadline += interval.period_ms;
        }
        earliest = std::min(earliest, deadline);
    }
    if (record_undo) {
        undo::Entry entry{};
        entry.op = undo::Operation::timer_frontier;
        entry.p.u64.a = header_.timer_frontier;
        journal_.entries.push_back(entry);
    }
    header_.timer_frontier = items_.ids[item_slot];
    timing::wheel::rekey(intervals_.wheel, item_slot, earliest);
    dirty_ = true;
}

}
