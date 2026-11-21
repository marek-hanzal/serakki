#pragma once

namespace serakki::checkpoint {
struct Checkpoint;
}

namespace serakki::world::state {
struct WorldState;
}

namespace neon {
class Config;
class Skb3Reader;
class World;

// Decodes and strictly validates a positional SKB3 Checkpoint directly from a streaming reader.
serakki::checkpoint::Checkpoint admit_checkpoint_skb3(Skb3Reader &reader, const Config &config);

/**
 * Builds a fresh World from validated state using the World's Config.
 */
void hydrate_world(World &world, const serakki::world::state::WorldState &state);

// Validates a live World against all admission invariants (used when world.needs_admission() or inspectWorld).
void validate_live_world(const World &world);

// Deep independent structural invariant check for inspectWorld.
void inspect_world_invariants(const World &world);

} // namespace neon
