#pragma once

#include "presentation-hint/schema/hint.hpp"

#include <span>
#include <vector>

namespace serakki::presentation::fact {
    struct Fact;
}

namespace serakki::item {
    struct Items;
}

namespace serakki::presentation::hint {

    struct Observation;

    /*
     * Selects the facts visible in this read in their pending order. A Board
     * requires a previous observation of the same lifetime. A Detail-only
     * read can display Job starts for its live watched Item.
     */
    [[nodiscard]] std::vector<Hint> select(
        std::span<const serakki::presentation::fact::Fact> facts,
        const serakki::item::Items &items,
        const Observation &observation
    );

} // namespace serakki::presentation::hint
