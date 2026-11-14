#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_identity/schema/identity_text.hpp"

#include <cstdint>

namespace serakki {

struct RuntimeJob {
    IdentityText id;
    IdentityText owner_item_id;
    Symbol production_uid;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

} // namespace serakki
