#pragma once

#include "engine_symbol/schema/symbol.hpp"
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
    RuntimeId space = 0;
    Position position;
};
struct CounterStateIssue {
    RuntimeId item_id{};
    std::uint32_t counter_uid;
    CounterStateIssueReason reason;
};
struct AtmosphereStateIssue {
    RuntimeId space = 0;
};
struct CurrentPlaylistMissingIssue {
    std::uint32_t playlist_uid;
};
struct InventoryIssue {
    std::optional<RuntimeId> item_id;
    RuntimeId space = 0;
    std::vector<RuntimeIssuePathPart> path;
    InventoryIssueReason reason;
};
struct DuplicateItemIdIssue {
    RuntimeId item_id{};
};
struct ItemScheduleIssue {
    RuntimeId item_id{};
    ScheduleIssueReason reason;
};
struct DuplicateJobIdIssue {
    RuntimeId job_id{};
};
struct JobOwnerMissingIssue {
    RuntimeId job_id{}, owner_item_id{};
};
struct JobOwnerMultipleActiveIssue {
    RuntimeId owner_item_id{};
    std::vector<RuntimeId> job_ids;
};
struct JobLineMissingIssue {
    RuntimeId job_id{}, owner_item_id{};
    std::uint32_t production_uid;
};
struct JobTimeInvalidIssue {
    RuntimeId job_id{};
    std::uint64_t duration_ms, remaining_ms;
    JobTimeIssueReason reason;
};
struct LocationOccupiedIssue {
    std::vector<RuntimeId> item_ids;
    RuntimeIssueLocation location;
};
struct LocationUnavailableIssue {
    RuntimeId item_id{};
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
