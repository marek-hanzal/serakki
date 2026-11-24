#pragma once

#include <string_view>

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {

    struct Session;

    /*
     * Settles one SKB3 command, then writes the reply after the transaction
     * and any gesture cleanup finish. The host owns the reusable Writer.
     */
    void command(Session &session, std::string_view bytes, skb3::Writer &writer);

} // namespace serakki::session
