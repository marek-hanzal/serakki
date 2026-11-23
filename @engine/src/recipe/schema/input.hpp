#pragma once

#include "config/config_types.hpp"
#include "kernel/types.hpp"

#include <cstdint>

namespace serakki::recipe {

/*
 * A material requirement that the Recipe's Job pays at start. The material
 * allocator matches distinct live Items against these compiled requirements.
 */
struct Input {
    /* Number of distinct Items that this input consumes. */
    std::uint64_t quantity = 0;

    /* Index of the bound Item or Group definition. Any uses kNoDef. */
    neon::DefIdx selector_idx = neon::kNoDef;

    /* Determines which definition set selector_idx addresses, or matches any Item. */
    neon::SelectorKind selector_kind = neon::SelectorKind::any;

    /* Limits eligible material cells relative to the producer's position on its Board. */
    neon::Reach reach = neon::Reach::board;
};

}
