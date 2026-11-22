#pragma once

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::index {

/*
 * Compares Board occupancy, Item and Space counts, and ordered Inventory
 * lists against the live rows. Explicit inspection and rollback tests use
 * this check because a checkpoint captures rows and rebuilds these indexes.
 */
void validate(const Runtime &world);

}
