#pragma once

#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "timing-wheel/schema/wheel.hpp"
#include "kernel/types.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::job {

/*
 * Slots for active Production Jobs, indexed by identity. The main list
 * determines checkpoint order. A separate list lets Tick visit just the
 * Jobs with Run while, and the timing wheel schedules Jobs with deadlines.
 * Freed slots stay deferred while undo can restore the original Job.
 */
struct Jobs {
    [[nodiscard]] LiveCount count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first() const noexcept;
    [[nodiscard]] serakki::slot::Slot next(serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_conditional() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_conditional(serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] const serakki::job::runtime::JobRuntime &operator[](serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot find(serakki::identity::Identity job_id) const noexcept;

  private:
    friend class serakki::runtime::Runtime;

    void link_order(serakki::slot::Slot job_slot, serakki::slot::Slot previous_slot, serakki::slot::Slot next_slot);
    void unlink_order(serakki::slot::Slot job_slot);
    void link_conditional(serakki::slot::Slot job_slot);
    void unlink_conditional(serakki::slot::Slot job_slot);

    std::vector<serakki::job::runtime::JobRuntime> rows;
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    serakki::slot::Slot conditional_head = neon::kNoSlot;
    serakki::slot::Slot conditional_tail = neon::kNoSlot;
    LiveCount live_count = 0;
    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
    timing::wheel::Wheel wheel;
    serakki::slot::SlotVector dirty_slots;
};

}
