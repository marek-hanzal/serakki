#pragma once

#include "population/schema/population_count.hpp"
#include "slot/schema/live_count.hpp"

namespace serakki::selector {
    struct Selector;
}

namespace serakki::population {
    struct Population;
}

namespace serakki::population {

    /*
     * Gives a population Range with "spaces" reach the exact count of matching
     * live Items, including Items inside Inventories. The Session maintains
     * the totals alongside the live Items, so the count takes constant time.
     *
     * population holds totals keyed by compiled Item and Group indexes.
     * item_count supplies the total for the Any selector. Supply both from
     * the same Session snapshot, including during a rewind.
     */
    [[nodiscard]] serakki::population::PopulationCount world(
        const serakki::population::Population &population,
        serakki::slot::LiveCount item_count,
        const serakki::selector::Selector &selector
    ) noexcept;

} // namespace serakki::population
