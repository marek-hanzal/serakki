#pragma once

#include "definition/schema/def_ref.hpp"
#include "outcome/schema/compiled.hpp"

#include <cstdint>

namespace serakki::outcome {

/* Changes the effective Atmosphere of the Space where the effect applies. */
struct Atmosphere {
    /* Definition to blend to. */
    Compiled<neon::DefRef> atmosphere = neon::DefRef{};

    /* Transition length in game milliseconds. Zero applies immediately. */
    Compiled<std::uint64_t> duration_ms = 0;
};

}
