#pragma once

#include "interaction-view/schema/target.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction::view {
    struct View;
}

namespace serakki::interaction {

    /*
     * Applies a newer preview revision for the matching live gesture.
     * An empty destination clears its preview.
     */
    void target(
        std::optional<view::View> &active,
        std::uint64_t interaction_id,
        std::uint64_t revision,
        std::optional<view::Target> destination
    ) noexcept;

} // namespace serakki::interaction
