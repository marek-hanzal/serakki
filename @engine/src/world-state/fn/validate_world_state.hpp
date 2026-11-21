#pragma once

namespace neon {
class Config;
}

namespace serakki::world::state {
struct WorldState;

/**
 * Checks the gameplay references and invariants in a WorldState against
 * its Config. Checkpoint readers and live World validation share this check.
 */
void validate_world_state(const WorldState &state, const neon::Config &config);

}
