#include "checkpoint/fn/write.hpp"

#include "session-state/fn/write.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::checkpoint::skb3 {

    namespace wire = serakki::skb3;

    void write(
        serakki::skb3::Writer &writer,
        const serakki::session::Session &session,
        std::uint64_t sequence,
        const serakki::random::State::Words &random_words
    ) {
        wire::writer::varint(writer, sequence);
        wire::writer::varint(writer, session.identity_cursor);
        for (const auto word : random_words) {
            wire::writer::varint(writer, word);
        }
        serakki::session::state::skb3::write(writer, session, false);
    }

} // namespace serakki::checkpoint::skb3
