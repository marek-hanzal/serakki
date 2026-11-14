#pragma once

#include "item_location/schema/board_location.hpp"

#include <cstddef>
#include <cstdint>
#include <nlohmann/json.hpp>
#include <optional>
#include <string>
#include <variant>
#include <vector>

namespace serakki {

enum class CounterStateIssueReason : std::uint8_t { invalid, unexpected };
enum class InventoryIssueReason : std::uint8_t {
    duplicate_owner,
    invalid_instance,
    missing_space,
    missing_owner,
    uninitialized_instance,
    self_contained
};
enum class ScheduleIssueReason : std::uint8_t { unexpected_state, missing_state, invalid_phase };
enum class JobTimeIssueReason : std::uint8_t {
    invalid_duration,
    invalid_remaining,
    remaining_exceeds_duration
};
using RuntimeIssuePathPart = std::variant<std::string, std::size_t>;
struct RuntimeIssueLocation {
    std::string space;
    Position position;
};
struct CounterStateIssue {
    std::string item_id, counter_uid;
    CounterStateIssueReason reason;
};
struct AtmosphereStateIssue {
    std::string space;
};
struct CurrentPlaylistMissingIssue {
    std::string playlist_uid;
};
struct InventoryIssue {
    std::optional<std::string> item_id;
    std::string space;
    std::vector<RuntimeIssuePathPart> path;
    InventoryIssueReason reason;
};
struct DuplicateItemIdIssue {
    std::string item_id;
};
struct ItemScheduleIssue {
    std::string item_id;
    ScheduleIssueReason reason;
};
struct DuplicateJobIdIssue {
    std::string job_id;
};
struct JobOwnerMissingIssue {
    std::string job_id, owner_item_id;
};
struct JobOwnerMultipleActiveIssue {
    std::string owner_item_id;
    std::vector<std::string> job_ids;
};
struct JobLineMissingIssue {
    std::string job_id, owner_item_id, production_uid;
};
struct JobTimeInvalidIssue {
    std::string job_id;
    std::uint64_t duration_ms, remaining_ms;
    JobTimeIssueReason reason;
};
struct LocationOccupiedIssue {
    std::vector<std::string> item_ids;
    RuntimeIssueLocation location;
};
struct LocationUnavailableIssue {
    std::string item_id;
    RuntimeIssueLocation location;
};
using RuntimeCheckIssue =
    std::variant<CounterStateIssue, AtmosphereStateIssue, CurrentPlaylistMissingIssue,
                 InventoryIssue, DuplicateItemIdIssue, ItemScheduleIssue, DuplicateJobIdIssue,
                 JobOwnerMissingIssue, JobOwnerMultipleActiveIssue, JobLineMissingIssue,
                 JobTimeInvalidIssue, LocationOccupiedIssue, LocationUnavailableIssue>;
struct RuntimeCheckResult {
    std::vector<RuntimeCheckIssue> issues;
};

// Projection belongs to the cold diagnostic boundary, after typed checks finish.
[[nodiscard]] nlohmann::ordered_json write_runtime_check_result(const RuntimeCheckResult &result);

} // namespace serakki
