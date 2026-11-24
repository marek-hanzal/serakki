#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>
#include <optional>

namespace serakki::presentation {

    struct State;

    /*
     * Applies a newer host selection. A different Board observation requires
     * a baseline, and a new watch binds the supplied Detail subject.
     */
    void observe(
        State &state,
        std::uint64_t revision,
        std::optional<std::uint64_t> observation,
        std::optional<std::uint64_t> watch,
        serakki::identity::Identity target,
        std::uint64_t sequence
    );

} // namespace serakki::presentation
