#pragma once

#include <cstdint>

namespace serakki::item {

    /* Insertion order of an Item across Spaces, retained when undo restores it. */
    using OrderKey = std::uint64_t;

} // namespace serakki::item
