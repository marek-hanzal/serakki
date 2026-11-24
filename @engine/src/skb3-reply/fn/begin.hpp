#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki {
    namespace skb3 {
        namespace message {
            enum class Kind : std::uint8_t;
        } // namespace message
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::skb3::reply {

    /*
     * Opens a reply whose body starts with the settled sequence and identity
     * cursor. This prefix lets the host associate a command or read with the
     * exact Session it observed.
     */
    void begin(
        Writer &writer,
        message::Kind kind,
        std::uint64_t operation,
        std::uint64_t sequence,
        serakki::identity::Identity identity_cursor
    );

} // namespace serakki::skb3::reply
