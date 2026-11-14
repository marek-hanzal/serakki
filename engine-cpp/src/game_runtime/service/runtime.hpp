#pragma once

#include "engine_profile/service/engine_profile.hpp"
#include "game_event/fn/project_committed_facts.hpp"
#include "game_random/service/seeded_random.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/runtime_draft.hpp"

#include <functional>
#include <type_traits>

namespace serakki {
class GameConfig;
void assert_valid(const RuntimeState &state, const GameConfig &config);

// Canonical publication owns State, entropy and event settlement together. The
// identity issuer is deliberately supplied by domain callers outside this owner.
class Runtime {
  public:
    Runtime(RuntimeState state, std::uint64_t sequence, std::string_view seed,
            std::shared_ptr<RuntimeMemory> memory, EngineProfile *profile = nullptr);

    [[nodiscard]] const RuntimeState &state() const noexcept { return state_; }
    [[nodiscard]] std::uint64_t sequence() const noexcept { return sequence_; }
    [[nodiscard]] const PagedArray<GameEvent> &events() const noexcept { return events_; }

    template <typename Operation>
    auto transact(const GameConfig &config, Operation &&operation, bool navigation_settled = false)
        -> std::invoke_result_t<Operation, const RuntimeState &, RuntimeDraft &, SeededRandom &> {
        using Result =
            std::invoke_result_t<Operation, const RuntimeState &, RuntimeDraft &, SeededRandom &>;
        static_assert(std::is_void_v<Result> || (!std::is_reference_v<Result> &&
                                                 std::is_nothrow_move_constructible_v<Result>),
                      "Committed operations return owned values with a nonthrowing move");
        admit_config(config);
        RuntimeDraft draft(state_, memory_);
        auto random = random_;
        if constexpr (std::is_void_v<Result>) {
            std::invoke(std::forward<Operation>(operation), state_, draft, random);
            settle(config, draft, std::move(random), navigation_settled);
        } else {
            auto result = std::invoke(std::forward<Operation>(operation), state_, draft, random);
            settle(config, draft, std::move(random), navigation_settled);
            return result;
        }
    }

  private:
    void admit_config(const GameConfig &config) const;
    void settle(const GameConfig &config, RuntimeDraft &draft, SeededRandom random,
                bool navigation_settled);
    std::shared_ptr<RuntimeMemory> memory_;
    RuntimeState state_;
    SeededRandom random_;
    PagedArray<GameEvent> events_;
    std::uint64_t sequence_;
    EngineProfile *profile_;
};

} // namespace serakki
