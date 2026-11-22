#include "skb3-checkpoint/fn/write.hpp"

#include "runtime/service/runtime.hpp"
#include "skb3-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::skb3::checkpoint {

void write(
    Writer &writer,
    const serakki::runtime::Runtime &runtime,
    std::uint64_t sequence,
    const serakki::random::RandomService::Words &random_words
) {
    writer::varint(writer, sequence);
    writer::varint(writer, runtime.identity_cursor());
    for (const auto word : random_words) writer::varint(writer, word);
    state::write(writer, runtime, false);
}

}
