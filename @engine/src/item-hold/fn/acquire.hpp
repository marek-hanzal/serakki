#pragma once

#include "item-hold/schema/hold.hpp"

#include <optional>

namespace serakki::item::reference {
struct Board;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::item::hold {

/*
 * Issues a hold for an unheld Item that still matches its Board reference.
 * A stale reference or an existing hold returns an empty result. The
 * caller owns the transaction and publication.
 */
[[nodiscard]] std::optional<Hold> acquire(
    serakki::runtime::Runtime &runtime,
    const serakki::item::reference::Board &item_reference
);

}
