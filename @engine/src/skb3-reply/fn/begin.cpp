#include "skb3-reply/fn/begin.hpp"

#include "identity/schema/identity.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki {
    namespace skb3 {
        namespace message {
            enum class Kind : std::uint8_t;
        } // namespace message
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3::reply {

    void begin(
        Writer &writer,
        message::Kind kind,
        std::uint64_t operation,
        std::uint64_t sequence,
        serakki::identity::Identity identity_cursor
    ) {
        writer::begin(writer, kind);
        writer::varint(writer, operation);
        writer::varint(writer, sequence);
        writer::varint(writer, identity_cursor);
    }

} // namespace serakki::skb3::reply
