#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_id/schema/runtime_id.hpp"

namespace serakki {

struct SpaceInstance {
    RuntimeId id{};
    RuntimeId owner_id{};
    Symbol creating_def;
    Symbol active_def;
};

} // namespace serakki
