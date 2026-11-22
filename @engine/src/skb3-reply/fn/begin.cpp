#include "skb3-reply/fn/begin.hpp"

#include "identity/schema/identity.hpp"
#include "skb3/service/writer.hpp"

#include <cstdint>

namespace serakki {
namespace skb3 {
namespace message {
enum class Kind : std::uint8_t;
}  // namespace message
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3::reply {

void begin(
    Writer &writer,
    message::Kind kind,
    std::uint64_t operation,
    std::uint64_t sequence,
    serakki::identity::Identity identity_cursor
) {
    writer.begin(kind);
    writer.varint(operation);
    writer.varint(sequence);
    writer.varint(identity_cursor);
}

}
