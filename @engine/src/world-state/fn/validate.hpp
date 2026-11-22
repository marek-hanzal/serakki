#pragma once

namespace neon {
class Config;
}

namespace serakki::world::state {
struct WorldState;

/*
 * Checks saved or captured gameplay state against its compiled Config.
 * Checkpoint decoding uses this to reject invalid references and values
 * before the state is used to restore a World.
 */
void validate(const WorldState &state, const neon::Config &config);

}
