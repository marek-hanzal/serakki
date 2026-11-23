#pragma once

#include "condition/schema/context.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::condition {

/*
 * Binds a Condition to its live Item owner. Population, origin, and Self
 * all read the current undo mark, so a projection sees one consistent view.
 */
[[nodiscard]] Context live(serakki::runtime::Runtime &runtime, serakki::slot::Slot owner_slot);

}
