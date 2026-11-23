#include "checkpoint/fn/write.hpp"

#include "runtime/service/runtime.hpp"
#include "runtime-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::checkpoint::skb3 {

namespace wire = serakki::skb3;

void write(
    serakki::skb3::Writer &writer,
    const serakki::runtime::Runtime &runtime,
    std::uint64_t sequence,
    const serakki::random::RandomService::Words &random_words
) {
    wire::writer::varint(writer, sequence);
    wire::writer::varint(writer, runtime.identity_cursor());
    for (const auto word : random_words) wire::writer::varint(writer, word);
    serakki::runtime::state::skb3::write(writer, runtime, false);
}

}
