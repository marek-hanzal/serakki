#include "condition/fn/pattern.hpp"

#include "board/fn/matches.hpp"
#include "condition/schema/catalog.hpp"
#include "condition/schema/pattern.hpp"
#include "condition/schema/pattern_cell.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "location/schema/location.hpp"
#include "selector/schema/selector.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstdint>
#include <span>

namespace serakki::condition {

    bool pattern(
        const Pattern &pattern,
        const serakki::location::Location &origin,
        const serakki::space::runtime::SpaceRuntime *space,
        const serakki::config::Config &config
    ) noexcept {
        if (pattern.occupancy_only) {
            std::uint16_t window = 0;
            if (space != nullptr) {
                for (int row_offset = -1; row_offset <= 1; ++row_offset) {
                    const int y = static_cast<int>(origin.y) + row_offset;
                    if (y < 0 || y >= static_cast<int>(space->height)) {
                        continue;
                    }
                    const std::uint64_t row = space->occupied_rows[y];
                    const std::uint64_t nearby = origin.x == 0 ? (row << 1U) : (row >> (origin.x - 1U));
                    window |=
                        static_cast<std::uint16_t>((nearby & 7ULL) << static_cast<unsigned>((row_offset + 1) * 3));
                }
            }
            return (window & pattern.required_mask) == pattern.required_mask && (window & pattern.empty_mask) == 0;
        }
        const auto cells = std::span<const PatternCell>(config.conditions.pattern_cells);
        for (const auto &cell : cells.subspan(pattern.cells.begin, pattern.cells.count)) {
            const std::int64_t x = static_cast<std::int64_t>(origin.x) + cell.offset_x;
            const std::int64_t y = static_cast<std::int64_t>(origin.y) + cell.offset_y;
            const bool hit = (space != nullptr && x >= 0 && y >= 0) &&
                             serakki::board::matches(
                                 *space,
                                 config,
                                 static_cast<std::uint64_t>(x),
                                 static_cast<std::uint64_t>(y),
                                 cell.expect_empty ? serakki::selector::Selector{} : cell.selector
                             );
            if (cell.expect_empty ? hit : !hit) {
                return false;
            }
        }
        return true;
    }

} // namespace serakki::condition
