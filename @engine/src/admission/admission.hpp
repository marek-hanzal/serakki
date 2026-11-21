#pragma once

#include "identity/schema/identity.hpp"
#include "random/service/random_service.hpp"
#include "world-state/schema/world_state.hpp"

#include <cstdint>

namespace neon {
class Config;
class Skb3Reader;
class Skb3Val;
class World;

struct AdmittedCheckpoint {
    serakki::world::state::WorldState state;
    serakki::identity::Identity identity_cursor = 0;
    std::uint64_t sequence = 0;
    serakki::random::RandomService::Words random_words{};
};

// Decodes and strictly validates an SKB3 tagged-value Checkpoint against `config`.
AdmittedCheckpoint admit_checkpoint(Skb3Val checkpoint_val, const Config &config);

// Decodes and strictly validates a positional SKB3 Checkpoint directly from a streaming reader.
AdmittedCheckpoint admit_checkpoint_skb3(Skb3Reader &reader, const Config &config);

/**
 * Builds a fresh World from validated state using the World's Config.
 */
void hydrate_world(World &world, const serakki::world::state::WorldState &state);

// Validates a live World against all admission invariants (used when world.needs_admission() or inspectWorld).
void validate_live_world(const World &world);

// Deep independent structural invariant check for inspectWorld.
void inspect_world_invariants(const World &world);

} // namespace neon
