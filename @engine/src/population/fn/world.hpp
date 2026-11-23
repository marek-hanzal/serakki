#pragma once

#include "runtime-index/schema/population_count.hpp"
#include "runtime/schema/live_count.hpp"

namespace serakki::selector {
struct Selector;
}

namespace serakki::runtime::index {
struct Population;
}

namespace serakki::population {

/*
 * Gives a population Range with "spaces" reach the exact count of matching
 * live Items, including Items inside Inventories. The Runtime maintains
 * the totals alongside the live Items, so the count takes constant time.
 *
 * population holds totals keyed by compiled Item and Group indexes.
 * item_count supplies the total for the Any selector. Supply both from
 * the same Runtime snapshot, including during a rewind.
 */
[[nodiscard]] serakki::runtime::index::PopulationCount world(
    const serakki::runtime::index::Population &population,
    serakki::runtime::LiveCount item_count,
    const serakki::selector::Selector &selector
) noexcept;

}
