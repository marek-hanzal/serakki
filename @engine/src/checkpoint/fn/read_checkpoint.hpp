#pragma once

namespace neon {
class Config;
class Skb3Reader;
}

namespace serakki::checkpoint {

struct Checkpoint;

/*
 * Reads one checkpoint body from the positioned SKB3 reader. Checks the
 * saved metadata and validates the Runtime state against the compiled Config.
 * Session can use the returned values to rebuild its World and resume its
 * identity, publication, and random streams.
 */
Checkpoint read_checkpoint(neon::Skb3Reader &reader, const neon::Config &config);

}
