#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <variant>
#include <vector>

namespace neon {

struct CounterIssue {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid counter = 0;
    bool known = false;
};

enum class ScheduleIssueReason : std::uint8_t {
    unexpected,
    missing,
    invalid_phase,
};

struct ScheduleIssue {
    serakki::identity::Identity item = 0;
    ScheduleIssueReason reason = ScheduleIssueReason::missing;
};

struct AtmosphereIssue {
    serakki::identity::Identity space = 0;
};

struct PlaylistIssue {
    serakki::uid::Uid playlist = 0;
};

struct JobReferenceIssue {
    serakki::identity::Identity job = 0;
    serakki::identity::Identity owner = 0;
    std::optional<serakki::uid::Uid> recipe;
};

struct JobTimeIssue {
    serakki::identity::Identity job = 0;
    std::uint64_t duration = 0;
    std::uint64_t remaining = 0;
};

struct LocationIssue {
    serakki::identity::Identity item = 0;
    serakki::board::location::Location location{};
};

struct OccupiedLocationIssue {
    std::vector<serakki::identity::Identity> items;
    serakki::board::location::Location location{};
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
