#pragma once

#include "catalog/schema/definition_id.hpp"

#include <cstdint>

namespace serakki {
    enum class SelectorKind : std::uint8_t { any, item, group };
    enum class Reach : std::uint8_t { board, self, adjacent, adjacent_or_two, two, away, world };

    struct Selector {
        SelectorKind kind = SelectorKind::any;
        CatalogReference definition;
    };

    struct Query {
        Selector selector;
        Reach reach = Reach::board;
    };

    struct GridPoint {
        std::uint64_t x = 0;
        std::uint64_t y = 0;
        friend bool operator==(GridPoint, GridPoint) = default;
    };

    struct ProgramRange {
        std::uint32_t begin = 0;
        std::uint32_t count = 0;
    };
} // namespace serakki
