#pragma once

#include <string_view>

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {

    struct Session;

    /*
     * Admits one SKB3 query and writes the reply from the settled Session.
     * Projections reuse Session buffers and can temporarily rewind for pinned reads.
     */
    void query(Session &session, std::string_view bytes, skb3::Writer &writer);

} // namespace serakki::session
