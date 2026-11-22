#include "world/world.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <string>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::item::handle::ItemHandle;
using serakki::slot::Slot;

std::uint64_t World::item_timer_remaining(Slot s, std::uint32_t receipt_slot) const noexcept {
    const std::uint64_t dl = item_timer_deadlines_[s][receipt_slot];
    std::uint64_t ref_tl = hdr_.timer_timeline_ms;
    if (hdr_.step_phase == StepPhase::jobs && item_id_[s] > hdr_.step_cutoff) {
        ref_tl = hdr_.timer_timeline_ms + kStepMs;
    } else if (hdr_.step_phase == StepPhase::intervals && item_id_[s] <= hdr_.step_cutoff &&
               item_id_[s] > hdr_.timer_frontier) {
        ref_tl = hdr_.timer_timeline_ms - kStepMs;
    }
    return dl > ref_tl ? (dl - ref_tl) : 0;
}

void World::activate_item_timers(Slot s) {
    if (!item_has_schedule_[s]) return;
    const auto &dls = item_timer_deadlines_[s];
    if (dls.empty()) return;
    std::uint64_t earliest = dls[0];
    for (std::size_t i = 1; i < dls.size(); ++i) {
        if (dls[i] < earliest) earliest = dls[i];
    }
    timer_wheel_.insert(s, earliest);
}

void World::deactivate_item_timers(Slot s) {
    timer_wheel_.erase(s);
}

void World::finalize_import() {
    // Activate timers for all imported scheduled items.
    for (Slot s = item_world_head_; s != kNoSlot; s = item_world_next_[s]) {
        if (item_has_schedule_[s]) activate_item_timers(s);
    }
}

void World::collect_due_timer_owners(Identity cutoff, std::vector<ItemHandle> &owners) {
    owners.clear();
    timer_wheel_.collect_due(hdr_.timer_timeline_ms, scratch_wheel_);
    for (Slot slot : scratch_wheel_) {
        const Identity id = item_id_[slot];
        if (id != 0 && id <= cutoff) owners.push_back(handle_of(slot));
    }
    std::ranges::sort(owners, {}, [this](ItemHandle handle) { return item_id_[handle.slot]; });
}

/*
 * The caller's Savepoint rolls back credited deadlines if a later Interval phase is invalid.
 */
void World::credit_timer_owner(Slot item_slot, std::vector<std::uint32_t> &due_indices) {
    due_indices.clear();
    const auto &intervals = cfg_.item(item_def_[item_slot]).intervals;
    const std::uint64_t timeline = hdr_.timer_timeline_ms;
    const std::uint64_t previous_timeline = timeline - kStepMs;
    auto &deadlines = item_timer_deadlines_[item_slot];
    const bool record_undo = tx_depth_ > 0 && !rewinding_;
    std::uint64_t earliest = std::numeric_limits<std::uint64_t>::max();
    for (std::uint32_t index = 0; index < intervals.size(); ++index) {
        const auto &interval = intervals[index];
        auto &deadline = deadlines[interval.receipt_slot];
        const std::uint64_t previous_remaining = deadline > previous_timeline ? deadline - previous_timeline : 0;
        if (previous_remaining == 0 || previous_remaining > interval.period_ms)
            throw Failure(WireErrorCode::invalid_runtime, "Interval phase is invalid.");
        if (deadline <= timeline) {
            due_indices.push_back(index);
            if (record_undo) {
                UndoEntry entry{};
                entry.op = UndoOp::item_timer_set;
                entry.aux16 = interval.receipt_slot;
                entry.slot = item_slot;
                entry.p.u64.a = deadline;
                undo_log_.push_back(entry);
            }
            deadline += interval.period_ms;
        }
        earliest = std::min(earliest, deadline);
    }
    if (record_undo) {
        UndoEntry entry{};
        entry.op = UndoOp::timer_frontier;
        entry.p.u64.a = hdr_.timer_frontier;
        undo_log_.push_back(entry);
    }
    hdr_.timer_frontier = item_id_[item_slot];
    timer_wheel_.rekey(item_slot, earliest);
    dirty_ = true;
}

} // namespace neon
