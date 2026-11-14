#pragma once

#include "condition/schema/condition_program.hpp"
#include "engine_symbol/service/symbol_table.hpp"
#include "game_start/schema/start_spec.hpp"
#include "item_apply_receive/schema/interaction.hpp"
#include "item_location/schema/board_location.hpp"
#include "item_schedule/schema/schedule_definition.hpp"
#include "production/schema/production.hpp"

#include <memory>
#include <memory_resource>
#include <nlohmann/json.hpp>
#include <span>
#include <vector>

namespace serakki {

struct InitialCounter {
    Symbol uid;
    CounterState state;
};
struct ItemDefinition {
    explicit ItemDefinition(std::pmr::memory_resource *memory)
        : groups(memory), counters(memory), conditions(memory), intervals(std::in_place, memory),
          interactions(std::in_place, memory) {}
    Symbol uid;
    const nlohmann::ordered_json *source{};
    std::pmr::vector<Symbol> groups;
    std::pmr::vector<InitialCounter> counters;
    std::pmr::vector<ConditionProgram> conditions;
    std::optional<Production> production;
    std::expected<std::pmr::vector<IntervalDefinition>, ProgramDiagnostic> intervals;
    std::expected<std::pmr::vector<InteractionRule>, ProgramDiagnostic> interactions;
    std::expected<ItemUi, ProgramDiagnostic> ui;
    std::expected<ItemTrigger, ProgramDiagnostic> trigger;
    [[nodiscard]] const ConditionProgram *condition(Symbol uid) const noexcept;
};
struct SpaceOccupant {
    Position position;
    Symbol item_uid;
};
struct SpaceDefinition {
    explicit SpaceDefinition(std::pmr::memory_resource *memory)
        : mask(memory), board(std::in_place, memory) {}
    Symbol uid, atmosphere_uid, global_instance;
    std::uint64_t width{}, height{};
    std::pmr::vector<Position> mask;
    std::expected<std::pmr::vector<SpaceOccupant>, ProgramDiagnostic> board;
    [[nodiscard]] BoardGeometry geometry() const noexcept { return {width, height, mask}; }
};
struct AtmospherePhase {
    Symbol uid;
    GameTime time;
};
struct AtmosphereDefinition {
    explicit AtmosphereDefinition(std::pmr::memory_resource *memory) : phases(memory) {}
    Symbol uid;
    std::pmr::vector<AtmospherePhase> phases;
};

// Definitions and programs become immutable after construction. Symbols retain
// Config vocabulary only; dynamic runtime identities use pooled IdentityText values.
class GameConfig {
  public:
    GameConfig(nlohmann::ordered_json source, std::shared_ptr<SymbolTable> symbols,
               std::shared_ptr<RuntimeMemory> memory);
    GameConfig(const GameConfig &) = delete;
    GameConfig &operator=(const GameConfig &) = delete;
    GameConfig(GameConfig &&) = delete;
    GameConfig &operator=(GameConfig &&) = delete;

    [[nodiscard]] SymbolTable &symbols() const noexcept { return *symbols_; }
    [[nodiscard]] const nlohmann::ordered_json &source() const noexcept { return source_; }
    [[nodiscard]] const ItemDefinition *item(Symbol uid) const noexcept;
    [[nodiscard]] const SpaceDefinition *space(Symbol uid) const noexcept;
    [[nodiscard]] const AtmosphereDefinition *atmosphere(Symbol uid) const noexcept;
    [[nodiscard]] bool has_counter(Symbol uid) const noexcept;
    [[nodiscard]] bool has_group(Symbol uid) const noexcept;
    [[nodiscard]] bool has_playlist(Symbol uid) const noexcept;
    [[nodiscard]] Symbol default_playlist_uid() const noexcept { return default_playlist_uid_; }
    [[nodiscard]] Symbol home_instance() const noexcept { return start_.current_space_instance; }
    [[nodiscard]] const StartSpec &start() const noexcept { return start_; }
    [[nodiscard]] std::span<const SpaceDefinition> spaces() const noexcept { return spaces_; }
    [[nodiscard]] std::uint32_t max_condition_depth() const noexcept {
        return max_condition_depth_;
    }

  private:
    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<SymbolTable> symbols_;
    nlohmann::ordered_json source_;
    std::pmr::vector<ItemDefinition> items_;
    std::pmr::vector<SpaceDefinition> spaces_;
    std::pmr::vector<AtmosphereDefinition> atmospheres_;
    std::pmr::vector<std::uint32_t> item_slots_, space_slots_, atmosphere_slots_;
    std::pmr::vector<bool> counter_members_, group_members_, playlist_members_;
    Symbol default_playlist_uid_;
    StartSpec start_;
    std::uint32_t max_condition_depth_{};
};

} // namespace serakki
