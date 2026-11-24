#include "undo/fn/reconcile.hpp"
#include "session/schema/session.hpp"

#include "interval/schema/schedule.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/schema/jobs.hpp"
#include "session/schema/header.hpp"
#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_count.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "timing-wheel/fn/reset_horizon.hpp"
#include "timing-wheel/schema/wheel.hpp"
#include "vector/fn/view.hpp"

#include <algorithm>
#include <cstddef>
#include <span>
#include <vector>

namespace serakki::undo {

    using serakki::simulation::kStepMs;
    using serakki::slot::Slot;

    serakki::slot::SlotCount deferred(const serakki::session::Session &session) noexcept {
        return session.items.deferred_free.size() + session.spaces.deferred_free.size() +
               session.jobs.deferred_free.size();
    }

    void flush_slots(serakki::session::Session &session) noexcept {
        auto flush = [](std::vector<Slot> &deferred, std::vector<Slot> &free_list, auto is_dead) {
            if (deferred.empty()) {
                return;
            }
            if (deferred.size() > 1) {
                std::ranges::sort(deferred);
                deferred.erase(std::ranges::unique(deferred).begin(), deferred.end());
            }
            for (Slot s : deferred) {
                if (is_dead(s)) {
                    free_list.push_back(s);
                }
            }
            deferred.clear();
        };
        flush(session.items.deferred_free, session.items.free_slots, [&](Slot s) {
            return session.items.ids[s] == 0;
        });
        flush(session.spaces.deferred_free, session.spaces.free_slots, [&](Slot s) {
            return !session.spaces.rows[s].alive;
        });
        flush(session.jobs.deferred_free, session.jobs.free_slots, [&](Slot s) {
            return !session.jobs.rows[s].alive;
        });
    }

    void flush_wheels(serakki::session::Session &session) {
        const bool timer_horizon_changed =
            (session.header.timer_timeline_ms / kStepMs) != session.intervals.wheel.horizon_step;
        if (!session.intervals.dirty_slots.empty()) {
            for (Slot s : session.intervals.dirty_slots) {
                session.items.timer_dirty[s] = 0;
                if (session.items.ids[s] == 0 || !session.items.schedule_present[s]) {
                    continue;
                }
                const auto deadlines = vector::view(session.items.deadlines[s]);
                if (deadlines.empty()) {
                    continue;
                }
                serakki::time::Milliseconds earliest = deadlines[0];
                for (std::size_t i = 1; i < deadlines.size(); ++i) {
                    if (deadlines[i] < earliest) {
                        earliest = deadlines[i];
                    }
                }
                if (timer_horizon_changed) {
                    timing::wheel::set_deadline_deferred(session.intervals.wheel, s, earliest);
                } else {
                    timing::wheel::rekey(session.intervals.wheel, s, earliest);
                }
            }
            session.intervals.dirty_slots.clear();
        }
        if (timer_horizon_changed) {
            timing::wheel::reset_horizon(session.intervals.wheel, session.header.timer_timeline_ms);
        }

        const bool job_horizon_changed = (session.header.job_timeline_ms / kStepMs) != session.jobs.wheel.horizon_step;
        if (!session.jobs.dirty_slots.empty()) {
            for (Slot s : session.jobs.dirty_slots) {
                auto &j = session.jobs.rows[s];
                j.wheel_dirty = false;
                if (!j.alive || j.conditional) {
                    continue;
                }
                if (job_horizon_changed) {
                    timing::wheel::set_deadline_deferred(session.jobs.wheel, s, j.deadline_ms);
                } else {
                    timing::wheel::rekey(session.jobs.wheel, s, j.deadline_ms);
                }
            }
            session.jobs.dirty_slots.clear();
        }
        if (job_horizon_changed) {
            timing::wheel::reset_horizon(session.jobs.wheel, session.header.job_timeline_ms);
        }
    }

} // namespace serakki::undo
