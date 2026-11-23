#pragma once

#include <string_view>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::session {

struct Session;

/*
 * Reads a SKB3 projection of the current Session. Query evaluation reuses
 * the Session's scratch buffers and leaves the committed state intact.
 */
void query(Session &session, std::string_view bytes, skb3::Writer &writer);

}
