#pragma once

#include "grid-position/schema/position.hpp"
#include "runtime-index/schema/population_count.hpp"

namespace neon {
class Config;
struct QuerySpec;
}

namespace serakki::space::runtime {
struct SpaceRuntime;
}

namespace serakki::population {

/*
 * Counts Items on a resolved Space for a Board-local reach. Neighborhood
 * scans can return a lower bound once at least stop_at Items match. A range
 * check supplies the count at which its result is already determined.
 */
[[nodiscard]] serakki::runtime::index::PopulationCount board(
    const serakki::space::runtime::SpaceRuntime &space,
    const neon::Config &config,
    const neon::QuerySpec &query,
    serakki::grid::Position position,
    serakki::runtime::index::PopulationCount stop_at
) noexcept;

}
