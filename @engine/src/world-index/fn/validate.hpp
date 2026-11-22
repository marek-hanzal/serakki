#pragma once

namespace neon {
class World;
}

namespace serakki::world::index {

/*
 * Compares Board occupancy, Item and Space counts, and ordered Inventory
 * lists against the live rows. Explicit inspection and rollback tests use
 * this check because a checkpoint captures rows and rebuilds these indexes.
 */
void validate(const neon::World &world);

}
