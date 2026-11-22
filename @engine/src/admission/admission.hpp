#pragma once

namespace serakki::world::state {
struct WorldState;
}

namespace neon {
class World;

/**
 * Builds a fresh World from validated state using the World's Config.
 */
void hydrate_world(World &world, const serakki::world::state::WorldState &state);

/* Checks live state admission and independently verifies the World indexes. */
void inspect_world_invariants(const World &world);

} // namespace neon
