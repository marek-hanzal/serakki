#pragma once

#include "job-handle/schema/job_handle.hpp"

#include <vector>

namespace serakki::job::handle {

    /**
     * Owned buffer of Job handles. Simulation refills it with the ready Jobs
     * before attempting completion and reuses its allocation between steps.
     */
    using JobHandleVector = std::vector<JobHandle>;

} // namespace serakki::job::handle
