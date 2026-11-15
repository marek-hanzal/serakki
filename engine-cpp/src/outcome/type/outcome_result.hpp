#pragma once

#include "condition/service/evaluate_condition.hpp"
#include "outcome/schema/outcome_program.hpp"
#include "production_job/schema/job.hpp"

#include <expected>
#include <string_view>
#include <variant>

namespace serakki {
class EngineError;
class GameConfig;

struct ItemHeldFailure {
    RuntimeId item_id{};
};
struct OrderUnavailableFailure {
    Symbol production_uid;
};
enum class MoveFailure : std::uint8_t { no_route, no_interaction };
struct MoveBlockedFailure {
    RuntimeId item_id{};
    Symbol item_uid;
    MoveFailure reason;
};
struct PlacementUnavailableFailure {
    Symbol item_uid;
    RuntimeId space{};
    Placement placement = Placement::drop;
    std::uint64_t quantity = 1, remaining_quantity = 1;
};
struct SpaceNotFoundFailure {
    RuntimeId space{};
    Symbol space_uid;
};
enum class InteractionBranch : std::uint8_t { dragged, target };
struct InteractionUnavailableFailure {
    Symbol interaction_uid;
    RuntimeId source_item_id{}, target_item_id{};
    std::size_t rule_index{};
    InteractionBranch branch = InteractionBranch::dragged;
    // A subject change has an exact identity; otherwise the Condition witness is
    // the admitted availability failure. Neither is recovered from wire JSON.
    RuntimeId changed_item_id{};
    ConditionResult condition{false, {}, {}, {}};
};
enum class InputPlanFailure : std::uint8_t { stale_or_duplicated, retired };
struct InputRunPlanFailure {
    RuntimeId owner_item_id{};
    Symbol production_uid;
    std::size_t input_index{};
    RuntimeId item_id{};
    InputPlanFailure reason = InputPlanFailure::stale_or_duplicated;
};
struct JobOwnerBusyFailure {
    RuntimeId owner_item_id{};
    // The rejected operation pins the exact paid population for later diagnostics.
    PagedArray<RuntimeJob> jobs;
};
enum class DropDestinationReason : std::uint8_t {
    missing_owner,
    missing_previous,
    self_inventory,
    full
};
struct DropDestinationFailure {
    RuntimeId owner_item_id{};
    DropDestinationReason reason;
    std::optional<PlacementUnavailableFailure> cause;
};
using OutcomeFailureReason =
    std::variant<ItemHeldFailure, OrderUnavailableFailure, MoveBlockedFailure,
                 PlacementUnavailableFailure, SpaceNotFoundFailure, InteractionUnavailableFailure,
                 InputRunPlanFailure, JobOwnerBusyFailure, DropDestinationFailure>;
struct OutcomeFailure {
    OutcomeFailureReason reason;
    std::string_view message;
};
using OutcomeStatus = std::expected<void, OutcomeFailure>;

[[nodiscard]] OutcomeStatus check_available(const RuntimeItem &item);
[[nodiscard]] EngineError outcome_error(OutcomeFailure failure, const GameConfig &config,
                                        const std::shared_ptr<RuntimeMemory> &memory);

} // namespace serakki
