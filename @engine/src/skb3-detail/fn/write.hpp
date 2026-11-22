#pragma once

#include <cstdint>

namespace serakki::detail::subject {
struct Subject;
}

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class ProjectionService;
}

namespace serakki::skb3::detail {

/*
 * Appends the watched Detail, including a retired subject until its watch
 * is cleared. Live Counters and Job progress stream from Runtime during the
 * read. The projection supplies the admitted lines and their order.
 */
void write(
    Writer &writer,
    serakki::runtime::Runtime &world,
    neon::ProjectionService &projection,
    std::uint64_t watch_id,
    const serakki::detail::subject::Subject &subject
);

}
