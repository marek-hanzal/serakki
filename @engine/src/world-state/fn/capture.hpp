#pragma once

namespace neon {
class World;
}

namespace serakki::world::state {
struct WorldState;

/*
 * Captures the live World's gameplay values as a detached WorldState.
 * Interaction holds are included so inspection can check the complete
 * live state against the World's Config.
 */
[[nodiscard]] WorldState capture(const neon::World &world);

}
