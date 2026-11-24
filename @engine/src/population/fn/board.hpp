#pragma once

#include "grid-position/schema/position.hpp"
#include "population/schema/population_count.hpp"

namespace serakki::config {
    struct Config;
}

namespace serakki::query {
    struct Query;
}

namespace serakki::space::runtime {
    struct SpaceRuntime;
}

namespace serakki::population {

    /*
     * Gives a Board-local population Range its count on the Space resolved
     * in the snapshot being evaluated. The query selects which Items qualify
     * and which cells are in reach of position. Config supplies the compiled
     * Item and Group definitions used to match occupied cells.
     *
     * Whole-Board, Self and Far counts are exact. A neighborhood scan can
     * return a lower bound once it reaches stop_at, and may exceed it when a
     * row contributes several matches. Set stop_at to the count that settles
     * the Range. For example, the third match fails a maximum of two.
     */
    [[nodiscard]] serakki::population::PopulationCount board(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::config::Config &config,
        const serakki::query::Query &query,
        serakki::grid::Position position,
        serakki::population::PopulationCount stop_at
    ) noexcept;

} // namespace serakki::population
