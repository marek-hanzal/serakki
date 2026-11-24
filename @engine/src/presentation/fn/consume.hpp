#pragma once

#include <cstdint>
#include <optional>

namespace serakki::presentation {

    struct State;

    /*
     * Acknowledges facts through a sequence and clears the matching baseline
     * and navigation. Returns whether the host still has a publication pending.
     */
    [[nodiscard]] bool consume(
        State &state,
        std::uint64_t through_sequence,
        std::uint64_t revision,
        std::uint64_t reset_revision,
        std::optional<std::uint64_t> navigation_sequence
    );

} // namespace serakki::presentation
