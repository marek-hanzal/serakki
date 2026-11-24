#include "population/fn/board.hpp"

#include "config/schema/config.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "population/schema/population_count.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/fn/matches.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <algorithm>
#include <bit>
#include <cstdint>
#include <cstdlib>
#include <span>
#include <vector>

namespace serakki::population {

    using serakki::definition::kNoIndex;
    using serakki::population::PopulationCount;
    using serakki::query::Reach;

    PopulationCount board(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::config::Config &config,
        const serakki::query::Query &query,
        serakki::grid::Position position,
        PopulationCount stop_at
    ) noexcept {
        const auto &selector = query.selector;
        const Reach reach = query.reach;

        const auto space_total = [&]() -> PopulationCount {
            switch (selector.kind) {
            case serakki::selector::Kind::any:
                return space.item_count;
            case serakki::selector::Kind::item:
                return definition::found(selector.target) ? space.count_by_item[selector.target.index] : 0;
            case serakki::selector::Kind::group:
                return definition::found(selector.target) ? space.count_by_group[selector.target.index] : 0;
            }
            return 0;
        };

        const PopulationCount total = space_total();
        if (reach == Reach::board || total == 0) {
            return total;
        }

        const std::span definitions{config.items.entries};
        if (reach == Reach::self) {
            if (position.x >= space.width || position.y >= space.height) {
                return 0;
            }
            const definition::Index definition =
                space.cell_defs[static_cast<std::size_t>(position.y) * space.width + position.x];
            return (definition != kNoIndex && serakki::selector::matches(definitions, definition, selector)) ? 1 : 0;
        }
        if (reach == Reach::away) {
            if (position.x >= space.width || position.y >= space.height) {
                return total;
            }
            const definition::Index definition =
                space.cell_defs[static_cast<std::size_t>(position.y) * space.width + position.x];
            return total -
                   ((definition != kNoIndex && serakki::selector::matches(definitions, definition, selector)) ? 1 : 0);
        }

        /* Bitboard Chebyshev neighborhood: close (1), near-close (1..2), near (2). */
        const int radius = (reach == Reach::adjacent) ? 1 : 2;
        const int center_x = static_cast<int>(position.x);
        const int center_y = static_cast<int>(position.y);
        const int first_row = std::max(0, center_y - radius);
        const int last_row = std::min(static_cast<int>(space.height) - 1, center_y + radius);
        const int first_column = std::max(0, center_x - radius);
        const int last_column = std::min(static_cast<int>(space.width) - 1, center_x + radius);
        if (first_column > last_column || first_row > last_row) {
            return 0;
        }

        const std::uint64_t full_column_mask =
            (last_column - first_column == 63)
                ? ~std::uint64_t{0}
                : (((std::uint64_t{1} << (last_column - first_column + 1)) - 1) << first_column);
        /* For Reach::two, the inner rows contribute only the two edge columns. */
        std::uint64_t ring_edge_mask = 0;
        if (reach == Reach::two) {
            if (center_x - 2 >= 0) {
                ring_edge_mask |= (std::uint64_t{1} << (center_x - 2));
            }
            if (center_x + 2 < space.width) {
                ring_edge_mask |= (std::uint64_t{1} << (center_x + 2));
            }
        }

        PopulationCount count = 0;
        for (int row = first_row; row <= last_row; ++row) {
            const int row_distance = std::abs(row - center_y);
            std::uint64_t column_mask = (reach == Reach::two && row_distance < 2) ? ring_edge_mask : full_column_mask;
            if (row_distance == 0 && reach != Reach::two && center_x >= 0 && center_x < space.width) {
                column_mask &= ~(std::uint64_t{1} << center_x);
            }
            std::uint64_t occupied = space.occupied_rows[row] & column_mask;
            if (!occupied) {
                continue;
            }

            if (selector.kind == serakki::selector::Kind::any) {
                count += static_cast<std::uint64_t>(std::popcount(occupied));
                if (count >= stop_at) {
                    return count;
                }
                continue;
            }

            const definition::Index *row_definitions =
                space.cell_defs.data() + static_cast<std::size_t>(row) * space.width;
            if (selector.kind == serakki::selector::Kind::item) {
                const definition::Index target_definition = selector.target.index;
                while (occupied) {
                    const int column = std::countr_zero(occupied);
                    occupied &= occupied - 1;
                    if (row_definitions[column] == target_definition) {
                        if (++count >= stop_at) {
                            return count;
                        }
                    }
                }
            } else {
                while (occupied) {
                    const int column = std::countr_zero(occupied);
                    occupied &= occupied - 1;
                    if (serakki::selector::matches(definitions, row_definitions[column], selector)) {
                        if (++count >= stop_at) {
                            return count;
                        }
                    }
                }
            }
        }
        return count;
    }

} // namespace serakki::population
