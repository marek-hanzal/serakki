#pragma once

#include "outcome/schema/choice.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/roll.hpp"

#include <cstdint>
#include <vector>

namespace serakki::outcome {

    /*
     * All Outcome programs compiled for one Config. Indexed ranges into shared
     * tables preserve authored order through compilation and selection.
     */
    struct Catalog {
        /* Programs addressed by compiled Recipes, Intervals and Contact rules. */
        std::vector<Program> programs;

        /* Branches stored together so an eligible weighted set is read in order. */
        std::vector<Choice> choices;

        /* Exclusive cumulative weight bounds in authored order for ungated sets. */
        std::vector<std::uint64_t> weights;

        /* Chance groups used by branches in roll form. */
        std::vector<Roll> rolls;

        /* Operations and gates used by sequences and passing rolls. */
        std::vector<Effect> effects;
    };

} // namespace serakki::outcome
