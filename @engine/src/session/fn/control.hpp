#pragma once

#include <string_view>

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {

    struct Session;

    /*
     * Applies one host control to the Session's view, gesture or pending
     * publication. The reply carries the current committed sequence and cursor.
     */
    void control(Session &session, std::string_view bytes, skb3::Writer &writer);

} // namespace serakki::session
