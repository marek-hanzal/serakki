#pragma once

#include "identity/schema/location.hpp"
#include "random/service/random.hpp"

#include <array>
#include <cstdint>
#include <optional>

namespace serakki::inline next {
    // One Board as a mover sees it, one bit per cell: enabled cells, occupied
    // cells (the mover's own cleared) and the endpoints it may contact.
    struct RouteBoard {
        std::array<std::uint64_t, 64> enabled{}, occupied{}, endpoints{};
        Position origin;
    };

    // The cell a mover steps to; a contact step reaches the endpoint on that cell.
    struct RouteStep {
        Position cell;
        bool contact = false;
    };

    // The first step toward the nearest reachable endpoint: breadth first over
    // the 8 neighbours, a diagonal needing both side cells free, the lowest cell
    // index winning among the nearest endpoints and among their first steps. An
    // endpoint one step away is contacted, never entered. No draw.
    [[nodiscard]] std::optional<RouteStep> route_toward(const RouteBoard &board);

    // A uniform pick among the free or contactable neighbours, in cell order;
    // a single choice draws nothing.
    [[nodiscard]] std::optional<RouteStep> route_wander(const RouteBoard &board, Random &random);
} // namespace serakki::inline next
