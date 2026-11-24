#pragma once

#include <cstdint>

namespace serakki::detail::subject {
    struct Subject;
}

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::detail::view::skb3 {

    /*
     * Appends the watched Detail, including a retired subject until its watch
     * is cleared. Live Counters and Job progress stream from Session during the
     * read. The projection supplies the admitted lines and their order.
     */
    void write(
        serakki::skb3::Writer &writer,
        serakki::session::Session &session,
        std::uint64_t watch_id,
        const serakki::detail::subject::Subject &subject,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::detail::view::skb3
