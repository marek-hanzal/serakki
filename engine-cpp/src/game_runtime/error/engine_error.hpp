#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_id/schema/runtime_id.hpp"

#include <cstdint>
#include <exception>
#include <memory>
#include <nlohmann/json.hpp>
#include <optional>
#include <string>
#include <string_view>

namespace serakki {

struct OutcomeFailure;
class GameConfig;
class RuntimeMemory;

enum class ErrorCode : std::uint8_t {
    invalid_message,
    invalid_runtime,
    cheats_disabled,
    unsupported_operation,
    admission_rejected,
    owner_unavailable,
    control_unavailable,
    stale_reference
};

enum class DomainTag : std::uint8_t {
    runtime_invalid,
    runtime_not_empty,
    action_line_unavailable,
    cheat_mode_disabled,
    exact_placement_unavailable,
    board_item_reference_conflict,
    revision_conflict,
    item_not_found,
    production_line_not_found,
    counter_missing,
    condition_evaluation,
    outcome_context_missing,
    order_reference,
    atmosphere_transition,
    job_not_found,
    job_not_ready,
    line_run_unavailable,
    item_held,
    order_unavailable,
    move_blocked,
    placement_unavailable,
    space_not_found,
    interaction_unavailable,
    interaction_same_item,
    interaction_rule_not_found,
    input_run_plan_invalid,
    job_owner_busy,
    drop_destination_unavailable
};

// A cold rejection already owns its exact diagnostic wire payload. Gameplay
// dispatch reads the closed tag, never JSON fields; expected Outcome blocks use
// their domain result instead of constructing or throwing this exception.
class EngineError final : public std::exception {
  public:
    EngineError(ErrorCode code, std::string message);
    [[nodiscard]] static EngineError domain(DomainTag tag, nlohmann::ordered_json data,
                                            std::string message);
    [[nodiscard]] static EngineError missing_item(RuntimeId item_id, std::string message,
                                                  Symbol item_uid = {});
    [[nodiscard]] const char *what() const noexcept override { return message_.c_str(); }
    [[nodiscard]] ErrorCode code() const noexcept { return code_; }
    [[nodiscard]] std::optional<DomainTag> tag() const noexcept { return tag_; }
    [[nodiscard]] const nlohmann::ordered_json &data() const noexcept { return data_; }
    [[nodiscard]] RuntimeId item_id() const noexcept { return item_id_; }
    [[nodiscard]] const OutcomeFailure *block() const noexcept { return block_.get(); }
    [[nodiscard]] nlohmann::ordered_json wire() const;

  private:
    ErrorCode code_;
    std::optional<DomainTag> tag_;
    std::string message_;
    nlohmann::ordered_json data_;
    RuntimeId item_id_{};
    std::shared_ptr<const OutcomeFailure> block_;
    friend EngineError outcome_error(OutcomeFailure failure, const GameConfig &config,
                                     const std::shared_ptr<RuntimeMemory> &memory);
};

[[nodiscard]] std::string_view error_code_name(ErrorCode code) noexcept;
[[nodiscard]] std::string_view domain_tag_name(DomainTag tag) noexcept;

} // namespace serakki
