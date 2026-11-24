#pragma once

#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item {
    struct Catalog;
}

namespace serakki::population {
    struct Population;
}

namespace serakki::space {
    struct Spaces;
}

namespace serakki::population {

    /* Adds one Item to the global and, if placed, Board Item and Group totals. */
    void increment(
        serakki::population::Population &population,
        serakki::space::Spaces &spaces,
        const serakki::item::Catalog &catalog,
        serakki::slot::Slot space_slot,
        definition::Index def_idx
    ) noexcept;

    /* Subtracts one Item from the same totals before its slot or location changes. */
    void decrement(
        serakki::population::Population &population,
        serakki::space::Spaces &spaces,
        const serakki::item::Catalog &catalog,
        serakki::slot::Slot space_slot,
        definition::Index def_idx
    ) noexcept;

} // namespace serakki::population
