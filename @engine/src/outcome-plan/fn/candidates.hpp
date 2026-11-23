#pragma once

#include <vector>

namespace serakki::outcome {
struct OrderTarget;
}

namespace serakki::board::location {
struct Location;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::outcome::plan {

struct OrderCandidate;

/*
 * Appends matching Order targets from the origin Board in the active
 * population snapshot. Each Order gets its own range ranked by distance,
 * row, column and identity.
 */
void candidates(
    const serakki::runtime::Runtime &runtime,
    const serakki::board::location::Location &origin,
    const outcome::OrderTarget &target,
    std::vector<OrderCandidate> &output
);

}
