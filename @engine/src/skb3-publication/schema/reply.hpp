#pragma once

#include <cstdint>

namespace serakki {
namespace board {
namespace observation {
struct Board;
}  // namespace observation
}  // namespace board
}  // namespace serakki

namespace neon {
class MovementService;
class ProjectionService;
class Presentation;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::skb3::publication {

/*
 * The settled Session and the host's previous observation for one
 * publication read. Projection can consult Runtime with temporary read
 * fences. The previous Board constrains which incremental hints apply.
 */
struct Reply {
    const neon::Presentation &presentation;
    neon::ProjectionService &projection;
    const neon::MovementService &movement;
    serakki::runtime::Runtime &runtime;
    const serakki::board::observation::Board *previous;
    std::uint64_t sequence;
    bool simple_mode;
};

}
