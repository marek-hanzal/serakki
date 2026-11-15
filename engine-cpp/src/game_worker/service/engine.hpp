#pragma once
#include "condition/service/evaluate_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_persistence/schema/checkpoint.hpp"
#include "game_runtime/service/runtime.hpp"
#include "item_move/fn/read_move_path.hpp"
#include "production_input/fn/allocate_materials.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
class JsonOutput;
// A command owns only its result/event batch and immutable definitions. Full world
// materialization is an explicit snapshot operation, never a command side effect.
struct AppliedResult {
    std::shared_ptr<const GameConfig> config;
    std::uint64_t sequence = 0;
    RuntimeId identity_cursor = 0;
    PagedArray<GameEvent> events;
    nlohmann::ordered_json outcome;
};
void append_applied(JsonOutput &output, const AppliedResult &result,
                    std::optional<double> core_ms = {});
[[nodiscard]] nlohmann::ordered_json write_applied(const AppliedResult &result);
[[nodiscard]] nlohmann::ordered_json read_numeric_json(std::string_view source);
class Engine {
  public:
    [[nodiscard]] static std::unique_ptr<Engine> create(const nlohmann::ordered_json &input);
    [[nodiscard]] AppliedResult command(const nlohmann::ordered_json &request);
    [[nodiscard]] Checkpoint snapshot() const;
    void append_snapshot(JsonOutput &output) const;
    [[nodiscard]] nlohmann::ordered_json diagnostics() const;

  private:
    Engine(std::shared_ptr<RuntimeMemory> memory, std::shared_ptr<const GameConfig> config,
           Checkpoint checkpoint, bool cheats, ProfileLevel level, std::size_t trace_capacity);
    [[nodiscard]] nlohmann::ordered_json dispatch(std::string_view op,
                                                  const nlohmann::ordered_json &payload);
    [[nodiscard]] AppliedResult response(std::uint64_t before,
                                         nlohmann::ordered_json outcome) const;
    void admit_origin(const nlohmann::ordered_json &origin) const;
    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<const GameConfig> config_;
    RuntimeIdAllocator identity_;
    EngineProfile profile_;
    ConditionEvaluator conditions_;
    MaterialAllocationScratch materials_;
    MovePathScratch moves_;
    Runtime runtime_;
    PagedArray<GameEvent> empty_events_;
    bool cheats_enabled_;
    std::uint64_t tick_counter_ = 0;
};
} // namespace serakki
