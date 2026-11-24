#pragma once

// IWYU pragma: begin_exports
#include "session-state/schema/atmosphere_issue.hpp"
#include "session-state/schema/counter_issue.hpp"
#include "session-state/schema/job_reference_issue.hpp"
#include "session-state/schema/job_time_issue.hpp"
#include "session-state/schema/location_issue.hpp"
#include "session-state/schema/occupied_location_issue.hpp"
#include "session-state/schema/playlist_issue.hpp"
#include "session-state/schema/schedule_issue.hpp"
// IWYU pragma: end_exports

#include <variant>

namespace serakki::session::state {

    /*
     * One gameplay invariant violation detected while validating a snapshot.
     * The validation failure groups issues in discovery order so a caller
     * receives the concrete references needed to diagnose a rejected State.
     */
    using Issue = std::variant<
        CounterIssue,
        ScheduleIssue,
        AtmosphereIssue,
        PlaylistIssue,
        JobReferenceIssue,
        JobTimeIssue,
        LocationIssue,
        OccupiedLocationIssue>;

} // namespace serakki::session::state
