#pragma once

#include "definition/schema/index.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "slot/schema/slot_vector.hpp"

#include <vector>

namespace serakki::simulation {

    /*
     * Reusable work lists for a Session's Tick. Each phase refills its own
     * buffers, so the following Tick keeps the capacity and captures new work.
     */
    struct Scratch {
        /* Conditional Jobs whose Run while gate passed at the step barrier. */
        serakki::slot::SlotVector runnable_conditional;

        /* Ready Jobs from both schedules, with identity checked at completion. */
        serakki::job::handle::JobHandleVector ready_jobs;

        /* Owners with a due Interval, captured in Item identity order. */
        std::vector<serakki::item::handle::ItemHandle> due_owners;

        /* Due definition indices for the current owner, in pulse order. */
        std::vector<definition::Index> due_intervals;

        /* Plan for one Job completion. Contact and Interval own their plans. */
        serakki::outcome::plan::Plan job_plan;
    };

} // namespace serakki::simulation
