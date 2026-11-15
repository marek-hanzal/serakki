#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "game_config/error/program_diagnostic.hpp"
#include "game_time/schema/game_time.hpp"

#include <expected>
#include <memory_resource>
#include <vector>

namespace serakki {

struct StartSpec {
    explicit StartSpec(std::pmr::memory_resource *memory)
        : initial_space_uids(std::in_place, memory) {}
    std::expected<GameTime, ProgramDiagnostic> time;
    Symbol current_space_uid;
    std::expected<std::pmr::vector<Symbol>, ProgramDiagnostic> initial_space_uids;
};

} // namespace serakki
