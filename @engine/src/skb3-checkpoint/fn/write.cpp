#include "skb3-checkpoint/fn/write.hpp"
#include "skb3/service/writer.hpp"

#include "runtime/service/runtime.hpp"
#include "skb3-state/fn/write.hpp"

#include <cstdint>

namespace serakki::skb3::checkpoint {

void write(
    Writer &writer,
    const serakki::runtime::Runtime &runtime,
    std::uint64_t sequence,
    const serakki::random::RandomService::Words &random_words
) {
    writer.varint(sequence);
    writer.varint(runtime.identity_cursor());
    for (const auto word : random_words) writer.varint(word);
    state::write(writer, runtime, false);
}

}
