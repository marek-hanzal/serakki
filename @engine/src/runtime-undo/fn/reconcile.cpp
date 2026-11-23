#include "runtime/service/runtime.hpp"

#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "runtime-interval/schema/schedule.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_count.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "timing-wheel/fn/reset_horizon.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <algorithm>
#include <cstddef>
#include <vector>

namespace serakki::runtime {

using neon::kStepMs;
using serakki::slot::Slot;

serakki::slot::SlotCount Runtime::deferred_free_total() const noexcept {
    return items_.deferred_free.size() + spaces_.deferred_free.size() + jobs_.deferred_free.size();
}

void Runtime::flush_deferred_frees() noexcept {
    auto flush = [](std::vector<Slot> &deferred, std::vector<Slot> &free_list, auto is_dead) {
        if (deferred.empty()) return;
        if (deferred.size() > 1) {
            std::ranges::sort(deferred);
            deferred.erase(std::ranges::unique(deferred).begin(), deferred.end());
        }
        for (Slot s : deferred) {
            if (is_dead(s)) free_list.push_back(s);
        }
        deferred.clear();
    };
    flush(items_.deferred_free, items_.free_slots, [&](Slot s) { return items_.ids[s] == 0; });
    flush(spaces_.deferred_free, spaces_.free_slots, [&](Slot s) { return !spaces_.rows[s].alive; });
    flush(jobs_.deferred_free, jobs_.free_slots, [&](Slot s) { return !jobs_.rows[s].alive; });
}

void Runtime::flush_deferred_wheels() {
    const bool timer_horizon_changed = (header_.timer_timeline_ms / kStepMs) != intervals_.wheel.horizon_step;
    if (!intervals_.dirty_slots.empty()) {
        for (Slot s : intervals_.dirty_slots) {
            items_.timer_dirty[s] = 0;
            if (items_.ids[s] == 0 || !items_.schedule_present[s]) continue;
            const auto &dls = items_.deadlines[s];
            if (dls.empty()) continue;
            serakki::time::Milliseconds earliest = dls[0];
            for (std::size_t i = 1; i < dls.size(); ++i) {
                if (dls[i] < earliest) earliest = dls[i];
            }
            if (timer_horizon_changed)
                timing::wheel::set_deadline_deferred(intervals_.wheel, s, earliest);
            else
                timing::wheel::rekey(intervals_.wheel, s, earliest);
        }
        intervals_.dirty_slots.clear();
    }
    if (timer_horizon_changed) timing::wheel::reset_horizon(intervals_.wheel, header_.timer_timeline_ms);

    const bool job_horizon_changed = (header_.job_timeline_ms / kStepMs) != jobs_.wheel.horizon_step;
    if (!jobs_.dirty_slots.empty()) {
        for (Slot s : jobs_.dirty_slots) {
            auto &j = jobs_.rows[s];
            j.wheel_dirty = false;
            if (!j.alive || j.conditional) continue;
            if (job_horizon_changed)
                timing::wheel::set_deadline_deferred(jobs_.wheel, s, j.deadline_ms);
            else
                timing::wheel::rekey(jobs_.wheel, s, j.deadline_ms);
        }
        jobs_.dirty_slots.clear();
    }
    if (job_horizon_changed) timing::wheel::reset_horizon(jobs_.wheel, header_.job_timeline_ms);
}

}
