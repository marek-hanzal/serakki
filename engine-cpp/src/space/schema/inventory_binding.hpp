#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_identity/schema/identity_text.hpp"

namespace serakki {

struct InventoryBinding {
    Symbol creating_space_uid;
    IdentityText instance;
};

} // namespace serakki
