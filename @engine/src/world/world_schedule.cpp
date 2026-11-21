#include "world/world.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace neon {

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
    const auto &def = cfg_.item(item_def_[s]);
    if (def.intervals_faulty || !def.intervals || def.intervals->empty()) {
        item_timer_fault_[s] = 1;
        timer_fault_owners_.push_back(s);
        return;
    }
    const auto &dls = item_timer_deadlines_[s];
    if (dls.empty()) return;
    std::uint64_t earliest = dls[0];
    for (std::size_t i = 1; i < dls.size(); ++i) {
        if (dls[i] < earliest) earliest = dls[i];
    }
    timer_wheel_.insert(s, earliest);
}

void World::deactivate_item_timers(Slot s) {
    if (item_timer_fault_[s]) {
        std::erase(timer_fault_owners_, s);
        item_timer_fault_[s] = 0;
    } else {
        timer_wheel_.erase(s);
    }
}

void World::update_item_timer_wheel(Slot s) {
    if (!item_has_schedule_[s] || item_timer_fault_[s]) return;
    const auto &dls = item_timer_deadlines_[s];
    if (dls.empty()) return;
    std::uint64_t earliest = dls[0];
    for (std::size_t i = 1; i < dls.size(); ++i) {
        if (dls[i] < earliest) earliest = dls[i];
    }
    timer_wheel_.rekey(s, earliest);
}

void World::finalize_import() {
    // Activate timers for all imported scheduled items.
    for (Slot s = item_world_head_; s != kNoSlot; s = item_world_next_[s]) {
        if (item_has_schedule_[s]) activate_item_timers(s);
    }
}

void World::collect_due_timer_owners(serakki::identity::Identity cutoff, serakki::slot::SlotVector &out) {
    out.clear();
    timer_wheel_.collect_due(hdr_.timer_timeline_ms, scratch_wheel_);
    for (Slot s : scratch_wheel_) {
        if (item_id_[s] != 0 && item_id_[s] <= cutoff) out.push_back(s);
    }
    for (Slot s : timer_fault_owners_) {
        if (item_id_[s] != 0 && item_id_[s] <= cutoff) out.push_back(s);
    }
    std::ranges::sort(out, [&](Slot a, Slot b) { return item_id_[a] < item_id_[b]; });
}

void World::credit_timer_owner(Slot s, std::vector<std::uint32_t> &due_indices) {
    due_indices.clear();
    const auto &def = cfg_.item(item_def_[s]);
    if (!def.intervals) throw Failure(WireErrorCode::invalid_runtime, def.intervals.error().message);
    const auto &timers = *def.intervals;
    for (const auto &iv : timers) {
        if (!iv.uid) throw Failure(WireErrorCode::invalid_runtime, iv.uid.error().message);
        if (!iv.period_ms) throw Failure(WireErrorCode::invalid_runtime, iv.period_ms.error().message);
        const auto &prog = cfg_.outcome(iv.outcome);
        if (!prog.available)
            throw Failure(WireErrorCode::invalid_runtime, prog.available.error().message);
    }
    const std::uint64_t prev_tl = hdr_.timer_timeline_ms - kStepMs;
    auto &dls = item_timer_deadlines_[s];
    for (std::uint32_t i = 0; i < timers.size(); ++i) {
        const auto &iv = timers[i];
        const std::uint64_t period = *iv.period_ms;
        const std::uint64_t dl = dls[iv.receipt_slot];
        const std::uint64_t pre_rem = dl > prev_tl ? (dl - prev_tl) : 0;
        if (period < kStepMs || period > kMaxSafeInt || pre_rem == 0 || pre_rem > period)
            throw Failure(WireErrorCode::invalid_runtime, "Interval phase is invalid.");
        if (dl <= hdr_.timer_timeline_ms) due_indices.push_back(i);
    }
    for (std::uint32_t i : due_indices) {
        const auto &iv = timers[i];
        const std::uint32_t rslot = iv.receipt_slot;
        if (tx_depth_ > 0 && !rewinding_) {
            UndoEntry e{};
            e.op = UndoOp::item_timer_set;
            e.aux16 = UndoEntry::checked_index(rslot);
            e.slot = s;
            e.p.u64.a = dls[rslot];
            undo_log_.push_back(e);
        }
        dls[rslot] += *iv.period_ms;
    }
    if (tx_depth_ > 0 && !rewinding_) {
        UndoEntry e{};
        e.op = UndoOp::timer_frontier;
        e.p.u64.a = hdr_.timer_frontier;
        undo_log_.push_back(e);
    }
    hdr_.timer_frontier = item_id_[s];
    update_item_timer_wheel(s);
    dirty_ = true;
}

} // namespace neon
