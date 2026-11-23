#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::outcome::plan {

/* Selects an Atmosphere for the Space captured at the Outcome origin. */
struct Atmosphere {
    /* Exact Space identity, checked again at application time. */
    serakki::identity::Identity space = 0;

    /* Atmosphere the effect selects. */
    serakki::uid::Uid atmosphere_uid = 0;

    /* Transition length in milliseconds, with zero for an immediate change. */
    std::uint64_t duration_ms = 0;
};

}
