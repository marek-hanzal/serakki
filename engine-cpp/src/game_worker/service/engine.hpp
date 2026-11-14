#pragma once

#include "condition/service/evaluate_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_persistence/schema/checkpoint.hpp"
#include "game_runtime/service/runtime.hpp"
#include "item_move/fn/read_move_path.hpp"
#include "production_input/fn/allocate_materials.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
class JsonOutput;

// A complete response owns its endpoint snapshot and Config. It can outlive the
// session, so encoding never observes a later invocation or a released definition.
struct AppliedResult {
    std::shared_ptr<const GameConfig> config;
    Checkpoint checkpoint;
    PagedArray<GameEvent> events;
    nlohmann::ordered_json outcome;
    std::optional<IdentityReplayReceipt> identity_replay;
    nlohmann::ordered_json runtime_identity;
};
void append_applied(JsonOutput &output, const AppliedResult &result);
[[nodiscard]] nlohmann::ordered_json write_applied(const AppliedResult &result);

class Engine {
  public:
    [[nodiscard]] static std::unique_ptr<Engine>
    from_bootstrap_json(std::string_view source, ProfileLevel profile = ProfileLevel::off,
                        std::size_t trace_capacity = 0);
    [[nodiscard]] static std::unique_ptr<Engine>
    from_session_json(std::string_view source, std::string_view identities_json,
                      ProfileLevel profile = ProfileLevel::off, std::size_t trace_capacity = 0);

    [[nodiscard]] AppliedResult take_bootstrap();
    [[nodiscard]] AppliedResult apply(std::string_view operation_json);
    [[nodiscard]] AppliedResult apply_recorded(std::string_view operation_json,
                                               std::span<const IdentityText> identities);
    // The scratch vector borrows this session's resource. Consume it before
    // releasing the Engine; individual opaque values retain their own payloads.
    [[nodiscard]] std::pmr::vector<IdentityText> read_identities(std::string_view source) const;
    [[nodiscard]] nlohmann::ordered_json checkpoint() const;
    void append_checkpoint(JsonOutput &output) const;
    [[nodiscard]] nlohmann::ordered_json diagnostics() const;

  private:
    Engine(std::shared_ptr<RuntimeMemory> memory, std::shared_ptr<SymbolTable> symbols,
           std::shared_ptr<const GameConfig> config, std::unique_ptr<RuntimeIdentity> identity,
           RuntimeState state, std::uint64_t sequence, std::string_view seed, bool cheats,
           bool independent_start, std::optional<IdentityReplayReceipt> bootstrap,
           ProfileLevel profile, std::size_t trace_capacity);
    [[nodiscard]] nlohmann::ordered_json run(std::string_view source);
    [[nodiscard]] nlohmann::ordered_json dispatch(std::string_view operation,
                                                  const nlohmann::ordered_json &payload);
    [[nodiscard]] AppliedResult response(std::uint64_t previous_sequence,
                                         nlohmann::ordered_json outcome,
                                         std::optional<IdentityReplayReceipt> replay = {}) const;
    void admit_origin(const nlohmann::ordered_json &origin) const;
    void record_failure(const EngineError &error);

    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<SymbolTable> symbols_;
    std::shared_ptr<const GameConfig> config_;
    std::unique_ptr<RuntimeIdentity> identity_;
    EngineProfile profile_;
    ConditionEvaluator conditions_;
    MaterialAllocationScratch materials_;
    MovePathScratch moves_;
    Runtime runtime_;
    PagedArray<GameEvent> empty_events_;
    bool cheats_enabled_, independent_start_, coverage_lost_ = false;
    std::optional<IdentityReplayReceipt> bootstrap_;
    std::uint64_t tick_counter_ = 0;
};

} // namespace serakki
