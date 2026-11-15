#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_id/schema/runtime_id.hpp"

namespace serakki {

struct RuntimeAtmosphere {
    RuntimeId space{};
    Symbol atmosphere_uid;
    // Omitted from_atmosphere_uid means no transition. Duration and elapsed then
    // carry no gameplay meaning and are excluded from the portable projection.
    Symbol from_atmosphere_uid;
    double duration = 0;
    double elapsed = 0;
};

} // namespace serakki
