#pragma once

#include "random/schema/state.hpp"

#include <cstdint>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::checkpoint::skb3 {

/*
 * Writes the durable checkpoint body. Sequence, identity cursor and RNG
 * words let a restored Session continue from precisely this point. State
 * is serialized in durable mode, which excludes temporary Item holds.
 */
void write(
    serakki::skb3::Writer &writer,
    const serakki::runtime::Runtime &runtime,
    std::uint64_t sequence,
    const serakki::random::State::Words &random_words
);

}
