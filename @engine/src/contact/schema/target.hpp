#pragma once

#include "definition/schema/index.hpp"

#include <cstdint>

namespace serakki::contact {

    /* The first rule targeting a particular opposing Item definition. */
    struct Target {
        /* Bound Item selector used as the lookup key. */
        definition::Index item;

        /* Position in the owner's authored rules, shared with Group and Any precedence. */
        std::uint32_t rule_index;
    };

} // namespace serakki::contact
