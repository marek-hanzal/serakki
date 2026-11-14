#pragma once

#include "game_event/schema/game_event.hpp"
#include "game_runtime/service/runtime_state.hpp"

#include <memory_resource>
#include <utility>
#include <vector>

namespace serakki {

class RuntimeDraft {
  private:
    std::shared_ptr<RuntimeMemory> memory_;
    bool changed_ = false;
    static std::shared_ptr<RuntimeMemory> checked_memory(const RuntimeState &state,
                                                         std::shared_ptr<RuntimeMemory> memory) {
        if (!memory || state.memory() != memory) {
            throw std::invalid_argument("A Runtime draft requires its State's memory owner");
        }
        return memory;
    }

  public:
    RuntimeDraft(RuntimeState initial, std::shared_ptr<RuntimeMemory> memory)
        : memory_(checked_memory(initial, std::move(memory))), state(std::move(initial)),
          facts(memory_.get()) {}
    RuntimeDraft(const RuntimeDraft &) = delete;
    RuntimeDraft &operator=(const RuntimeDraft &) = delete;
    RuntimeDraft(RuntimeDraft &&) noexcept = default;
    RuntimeDraft &operator=(RuntimeDraft &&) = delete;

    RuntimeState state;
    std::pmr::vector<EngineFact> facts;

    [[nodiscard]] const std::shared_ptr<RuntimeMemory> &memory() const noexcept { return memory_; }
    [[nodiscard]] bool changed() const noexcept { return changed_; }
    // Mutation provenance belongs to this unpublished path. Equal final values do
    // not erase an adopted TS Runtime change, and rejected children cannot mark it.
    void touch() noexcept { changed_ = true; }
    [[nodiscard]] RuntimeDraft fork() const { return RuntimeDraft(state, memory_); }
    void adopt(RuntimeDraft child) {
        if (child.memory_ != memory_ || child.state.memory() != memory_) {
            throw std::invalid_argument("Adoption requires one Runtime memory namespace");
        }
        facts.insert(facts.end(), std::make_move_iterator(child.facts.begin()),
                     std::make_move_iterator(child.facts.end()));
        state = std::move(child.state);
        changed_ = changed_ || child.changed_;
    }
};

} // namespace serakki
