#pragma once

#include "definition/schema/index.hpp"
#include "query/schema/reach.hpp"
#include "selector/schema/kind.hpp"

#include <cstdint>

namespace serakki::recipe {

    /*
     * A material requirement that the Recipe's Job pays at start. The material
     * allocator matches distinct live Items against these compiled requirements.
     */
    struct Input {
        /* Number of distinct Items that this input consumes. */
        std::uint64_t quantity = 0;

        /* Index of the bound Item or Group definition. Any uses kNoIndex. */
        definition::Index selector_idx = definition::kNoIndex;

        /* Determines which definition set selector_idx addresses, or matches any Item. */
        serakki::selector::Kind selector_kind = serakki::selector::Kind::any;

        /* Limits eligible material cells relative to the producer's position on its Board. */
        serakki::query::Reach reach = serakki::query::Reach::board;
    };

} // namespace serakki::recipe
