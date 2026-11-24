#pragma once

#include "config/schema/slice.hpp"

#include <cstdint>

namespace serakki::outcome {

    /* One probability check for a group of sibling effects. */
    struct Roll {
        /* Whole percentages that share the same random selection scale. */
        static constexpr std::uint32_t kPercentScale = 100;

        /* Whole-percent chance admitted at Construct. Zero and 100 consume no draw. */
        std::uint32_t chance = kPercentScale;

        /* Effects resolved in authored order when the draw passes. */
        config::Slice effects{};
    };

} // namespace serakki::outcome
