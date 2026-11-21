#pragma once

#include "kernel/types.hpp"

#include <cstdint>
#include <optional>
#include <variant>
#include <vector>

namespace neon {

struct CounterIssue {
    Identity item = 0;
    DefUid counter = 0;
    bool known = false;
};

enum class ScheduleIssueReason : std::uint8_t {
    unexpected,
    missing,
    invalid_phase,
};

struct ScheduleIssue {
    Identity item = 0;
    ScheduleIssueReason reason = ScheduleIssueReason::missing;
};

struct AtmosphereIssue {
    Identity space = 0;
};

struct PlaylistIssue {
    DefUid playlist = 0;
};

struct JobReferenceIssue {
    Identity job = 0;
    Identity owner = 0;
    std::optional<DefUid> recipe;
};

struct JobTimeIssue {
    Identity job = 0;
    std::uint64_t duration = 0;
    std::uint64_t remaining = 0;
};

struct LocationIssue {
    Identity item = 0;
    BoardLoc location{};
};

struct OccupiedLocationIssue {
    std::vector<Identity> items;
    BoardLoc location{};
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

} // namespace neon
