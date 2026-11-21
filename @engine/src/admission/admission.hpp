#pragma once

#include "kernel/random.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "world/receipts.hpp"
#include "world/world_types.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace neon {
class Config;
class Skb3Reader;
class Skb3Val;
class World;

struct SpaceImage {
    Identity id = 0;
    Identity owner = 0;
    DefUid creating_def = 0;
    DefUid active_def = 0;
};

struct JobImage {
    Identity id = 0;
    Identity owner = 0;
    DefUid recipe = 0;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

struct AtmoImage {
    Identity space = 0;
    DefUid target = 0;
    std::optional<AtmoTransition> transition;
};

struct WorldImage {
    Clock time{};
    bool entry_seen = false;
    bool cheats_ever_enabled = false;
    bool speed_up = false;
    Identity current_space = 0;
    Identity previous_space = 0;
    DefUid playlist_uid = 0;
    std::vector<SpaceImage> spaces;
    std::vector<CapturedItem> items;
    std::vector<JobImage> jobs;
    std::optional<std::vector<AtmoImage>> atmospheres;
};

struct AdmittedCheckpoint {
    WorldImage state;
    Identity identity_cursor = 0;
    std::uint64_t sequence = 0;
    Random::Words random_words{};
};

// Decodes and strictly validates an SKB3 tagged-value Checkpoint against `config`.
AdmittedCheckpoint admit_checkpoint(Skb3Val checkpoint_val, const Config &config);

// Decodes and strictly validates a positional SKB3 Checkpoint directly from a streaming reader.
AdmittedCheckpoint admit_checkpoint_skb3(Skb3Reader &reader, const Config &config);

// Hydrates an admitted WorldImage into a fresh World.
void hydrate_world(World &world, const WorldImage &image);

// Validates a live World against all admission invariants (used when world.needs_admission() or inspectWorld).
void validate_live_world(const World &world);

// Deep independent structural invariant check for inspectWorld.
void inspect_world_invariants(const World &world);

} // namespace neon
