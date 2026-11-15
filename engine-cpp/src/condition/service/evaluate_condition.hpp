#pragma once

#include "condition/schema/condition_program.hpp"
#include "game_runtime/service/runtime_state.hpp"

#include <expected>
#include <memory>

namespace serakki {

class GameConfig;
class EngineProfile;

// Captured Self may be a newborn absent from facts. Receipt ranges belong to its
// exact subject_state; context_state independently owns origin geometry/environment.
struct ConditionContext {
    const RuntimeState &facts;
    Symbol definitions_uid;
    const RuntimeState &subject_state;
    const RuntimeItem *subject;
    RuntimeId subject_item_id{};
    const RuntimeState &context_state;
    std::optional<BoardLocation> origin;
};

struct ConditionResult {
    bool active;
    Symbol condition_uid;
    ConditionProvenance provenance;
    bool has_hint = false;
};

// One sequential operation scratch. Construction reserves the prepared program's
// maximum group depth; evaluation never creates JSON, strings or a fresh stack.
class ConditionEvaluator {
  public:
    ConditionEvaluator(const GameConfig &config, std::shared_ptr<RuntimeMemory> memory,
                       EngineProfile *profile = nullptr);
    [[nodiscard]] const std::shared_ptr<RuntimeMemory> &memory() const noexcept { return memory_; }
    [[nodiscard]] std::expected<ConditionResult, ConditionError>
    evaluate(Symbol condition_uid, const ConditionContext &context, bool explain = false,
             std::uint64_t tick = 0);

  private:
    struct Frame {
        ConditionStepKind kind;
        std::uint32_t end, last_hint;
        std::uint32_t first = ConditionStep::absent;
        std::uint32_t failure = ConditionStep::absent;
    };
    const GameConfig &config_;
    std::shared_ptr<RuntimeMemory> memory_;
    std::pmr::vector<Frame> frames_;
    EngineProfile *profile_;
};

} // namespace serakki
