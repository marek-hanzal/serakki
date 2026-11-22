#pragma once

#include "runtime-index/schema/population_count.hpp"
#include "runtime/schema/live_count.hpp"

namespace neon {
struct Selector;
}

namespace serakki::runtime::index {
struct Population;
}

namespace serakki::population {

/*
 * Counts matching live Items across the Runtime. Any uses the Items total.
 * The compiled Item and Group indexes address their population counters.
 * Supply the total and the counters from the same Runtime snapshot.
 */
[[nodiscard]] serakki::runtime::index::PopulationCount world(
    const serakki::runtime::index::Population &population,
    serakki::runtime::LiveCount item_count,
    const neon::Selector &selector
) noexcept;

}
