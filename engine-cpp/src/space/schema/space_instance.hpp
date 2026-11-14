#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_identity/schema/identity_text.hpp"

namespace serakki {

struct SpaceInstance {
    IdentityText id;
    Symbol space_uid;
};

} // namespace serakki
