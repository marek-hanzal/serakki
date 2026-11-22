#pragma once

#include <cstdint>

namespace serakki::skb3 {
struct Writer;
}

namespace neon {
class Presentation;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::skb3::publication::context {

/*
 * Writes the context used to decide whether the host needs a full
 * publication. Population, Board generation and current watch all refer
 * to the same committed sequence and identity cursor.
 */
void write(
    Writer &writer,
    const serakki::runtime::Runtime &runtime,
    const neon::Presentation &presentation,
    std::uint64_t sequence
);

}
