#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "item_location/schema/board_location.hpp"
#include "runtime_identity/schema/identity_text.hpp"

#include <cstdint>

namespace serakki {

enum class SelectorKind : std::uint8_t { any, item, group };
struct Selector {
    SelectorKind kind = SelectorKind::any;
    Symbol uid;
};

enum class QueryDistance : std::uint8_t { any, self, close, near_close, near, far, spaces };
struct ItemQuery {
    Selector selector;
    QueryDistance distance = QueryDistance::any;
};

[[nodiscard]] inline bool matches_distance(QueryDistance reach, const IdentityText &origin_space,
                                           Position origin, const IdentityText &candidate_space,
                                           Position candidate) noexcept {
    if (reach == QueryDistance::spaces)
        return true;
    if (origin_space != candidate_space)
        return false;
    const auto dx = origin.x > candidate.x ? origin.x - candidate.x : candidate.x - origin.x;
    const auto dy = origin.y > candidate.y ? origin.y - candidate.y : candidate.y - origin.y;
    const auto distance = dx > dy ? dx : dy;
    switch (reach) {
    case QueryDistance::any:
        return true;
    case QueryDistance::self:
        return distance == 0;
    case QueryDistance::close:
        return distance == 1;
    case QueryDistance::near_close:
        return distance >= 1 && distance <= 2;
    case QueryDistance::near:
        return distance == 2;
    case QueryDistance::far:
        return distance > 0;
    case QueryDistance::spaces:
        return true;
    }
    return false;
}

} // namespace serakki
