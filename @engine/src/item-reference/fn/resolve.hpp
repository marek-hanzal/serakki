#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::item::reference {

struct Reference;

/*
 * Resolves an Item reference against the live Runtime. Exact references
 * distinguish a missing identity from a stale revision. Board references
 * report a conflict if the identity, definition, or cell differs.
 */
[[nodiscard]] serakki::slot::Slot resolve(const serakki::runtime::Runtime &runtime, const Reference &item_reference);

}
