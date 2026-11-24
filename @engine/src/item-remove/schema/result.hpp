#pragma once

#include <cstdint>

namespace serakki::item::remove {

    /*
     * References the final Item snapshot retained by this command's Records.
     */
    struct Result {
        std::uint32_t capture = 0;
    };

} // namespace serakki::item::remove
