#pragma once

#include "world/schema/item.hpp"
#include <variant>

namespace serakki {
    struct CounterIssue {
        Identity item;
        DefinitionId counter;
        bool known;
    };
    enum class ScheduleIssueReason : std::uint8_t { unexpected, missing, invalid_phase };

    struct ScheduleIssue {
        Identity item;
        ScheduleIssueReason reason;
    };

    struct AtmosphereIssue {
        Identity space;
    };

    struct PlaylistIssue {
        DefinitionId playlist;
    };

    struct JobReferenceIssue {
        Identity job, owner;
        std::optional<DefinitionId> recipe;
    };

    struct JobTimeIssue {
        Identity job;
        std::uint64_t duration, remaining;
    };

    struct LocationIssue {
        Identity item;
        BoardLocation location;
    };

    struct OccupiedLocationIssue {
        std::vector<Identity> items;
        BoardLocation location;
    };

    using WorldIssue = std::variant<
        CounterIssue,
        ScheduleIssue,
        AtmosphereIssue,
        PlaylistIssue,
        JobReferenceIssue,
        JobTimeIssue,
        LocationIssue,
        OccupiedLocationIssue>;
} // namespace serakki
