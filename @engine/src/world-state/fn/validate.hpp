#pragma once

namespace neon {
class Config;
class World;
}

namespace serakki::world::state {
struct WorldState;

/*
 * Checks saved or captured gameplay state against its compiled Config.
 * Checkpoint decoding uses this to reject invalid references and values
 * before the state is used to restore a World.
 */
void validate(const WorldState &state, const neon::Config &config);

/*
 * Captures live gameplay state, including interaction holds, and applies
 * the shared state validation against the World's Config.
 */
void validate(const neon::World &world);

}
