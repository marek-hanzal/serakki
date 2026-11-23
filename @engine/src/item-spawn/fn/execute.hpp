#pragma once

#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::placement {
struct Scratch;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
struct Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::item::spawn {

struct Result;

/*
 * Places one Item around the supplied Board origin, or around the center
 * of the active Space. Records the chosen placement for publication.
 * The caller owns the transaction, candidate random state, and scratch.
 */
[[nodiscard]] Result execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::uid::Uid item_uid,
    const std::optional<serakki::board::location::Location> &origin,
    serakki::random::RandomService &random,
    serakki::placement::Scratch &scratch
);

}
