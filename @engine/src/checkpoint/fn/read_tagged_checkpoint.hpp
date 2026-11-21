#pragma once

namespace neon {
class Config;
class Skb3Val;
}

namespace serakki::checkpoint {
struct Checkpoint;

/**
 * Reads a Checkpoint from a parsed SKB3 tagged value. The reader checks the
 * saved Session metadata and validates WorldState against the loaded Config
 * before returning the value for restore.
 */
Checkpoint read_tagged_checkpoint(neon::Skb3Val value, const neon::Config &config);

}
