#pragma once

#include <cstdint>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::presentation {
struct State;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::presentation::skb3 {

/*
 * Writes the context used to decide whether the host needs a full
 * publication. Population, Board generation and current watch all refer
 * to the same committed sequence and identity cursor.
 */
void context(
    serakki::skb3::Writer &writer,
    const serakki::runtime::Runtime &runtime,
    const serakki::presentation::State &presentation,
    std::uint64_t sequence
);

}
