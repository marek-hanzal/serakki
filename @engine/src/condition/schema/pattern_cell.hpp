#pragma once

#include "selector/schema/selector.hpp"

#include <cstdint>

namespace serakki::condition {

    /* An authored assertion about one of the eight cells around a Board origin. */
    struct PatternCell {
        /* Column offset from the origin. */
        std::int8_t offset_x = 0;

        /* Row offset from the origin. */
        std::int8_t offset_y = 0;

        /* True if only an empty or out-of-Board cell satisfies this entry. */
        bool expect_empty = false;

        /* Which occupant satisfies a non-empty assertion. */
        selector::Selector selector{};
    };

} // namespace serakki::condition
