#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_identity/schema/identity_text.hpp"

namespace serakki {

struct RuntimeAtmosphere {
    IdentityText space;
    Symbol atmosphere_uid;
    // Omitted from_atmosphere_uid means no transition. Duration and elapsed then
    // carry no gameplay meaning and are excluded from the portable projection.
    Symbol from_atmosphere_uid;
    double duration = 0;
    double elapsed = 0;
};

} // namespace serakki
