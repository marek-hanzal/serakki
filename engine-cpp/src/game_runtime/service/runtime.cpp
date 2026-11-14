#include "game_runtime/service/runtime.hpp"
#include "game_config/schema/game_config.hpp"

namespace serakki {
namespace {
constexpr std::uint64_t max_sequence = 9'007'199'254'740'991;
}

Runtime::Runtime(RuntimeState state, std::uint64_t sequence, std::string_view seed,
                 std::shared_ptr<RuntimeMemory> memory, EngineProfile *profile)
    : memory_(std::move(memory)), state_(std::move(state)), random_(seed, memory_),
      events_(memory_), sequence_(sequence), profile_(profile) {
    if (state_.memory() != memory_) {
        throw EngineError(ErrorCode::invalid_runtime,
                          "Runtime and State require one memory namespace.");
    }
    if (sequence > max_sequence) {
        throw EngineError(ErrorCode::invalid_runtime,
                          "Commit sequence exceeds the client number range.");
    }
}

void Runtime::admit_config(const GameConfig &config) const {
    if (&state_.symbols() != &config.symbols()) {
        throw EngineError(ErrorCode::invalid_runtime,
                          "Runtime and Config require the same definition vocabulary owner.");
    }
}

void Runtime::settle(const GameConfig &config, RuntimeDraft &draft, SeededRandom random,
                     bool navigation_settled) {
    if (draft.memory() != memory_ || draft.state.memory() != memory_) {
        throw EngineError(ErrorCode::invalid_runtime,
                          "A candidate cannot replace its Runtime memory namespace.");
    }
    if (!navigation_settled && draft.state.current_space != state_.current_space &&
        draft.state.space_definition(state_.current_space).present()) {
        draft.state.previous_space = state_.current_space;
        draft.touch();
    }
    {
        // This public Runtime accepts arbitrary native predecessors and Config
        // owners. No admission proof is inferred from an unchanged draft.
        ProfileScope scope(profile_, ProfileOperation::validation, sequence_);
        assert_valid(draft.state, config);
        scope.work_units(draft.state.item_count());
    }
    auto events = project_committed_facts(state_, draft.state, draft.facts, memory_, profile_);
    if (draft.changed() || events.size() != 0) {
        if (sequence_ == max_sequence) {
            throw EngineError(ErrorCode::invalid_runtime, "Commit sequence exhausted.");
        }
        // Everything fallible has settled before canonical values are replaced.
        state_ = std::move(draft.state);
        events_ = std::move(events);
        ++sequence_;
    }
    random_ = std::move(random);
}
} // namespace serakki
