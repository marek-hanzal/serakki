#include "placement/fn/plan.hpp"

#include "board/schema/rows.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "placement/schema/kind.hpp"
#include "placement/schema/scratch.hpp"
#include "random/fn/integer.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/schema/definition.hpp"

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <optional>
#include <span>
#include <vector>

namespace serakki::placement {

    using serakki::grid::Position;

    namespace {

        /*
         * Extends the plan up to quantity cells by scanning rings around an in-bounds
         * anchor. Clearing each chosen bit keeps later searches from choosing it again.
         */
        void collect_nearest(
            board::Rows &available_rows,
            std::uint8_t width,
            std::uint8_t height,
            int anchor_x,
            int anchor_y,
            std::uint64_t quantity,
            std::vector<Position> &positions
        ) {
            const std::uint64_t anchor_bit = std::uint64_t{1} << anchor_x;
            if (available_rows[anchor_y] & anchor_bit) {
                available_rows[anchor_y] &= ~anchor_bit;
                positions.push_back({static_cast<std::uint64_t>(anchor_x), static_cast<std::uint64_t>(anchor_y)});
                if (positions.size() == quantity) {
                    return;
                }
            }

            const int max_x_distance = std::max(anchor_x, static_cast<int>(width) - 1 - anchor_x);
            const int max_y_distance = std::max(anchor_y, static_cast<int>(height) - 1 - anchor_y);
            const int max_distance = max_x_distance + max_y_distance;

            for (int distance = 1; distance <= max_distance; ++distance) {
                const int first_y = std::max(0, anchor_y - distance);
                const int last_y = std::min(static_cast<int>(height) - 1, anchor_y + distance);
                for (int y = first_y; y <= last_y; ++y) {
                    const std::uint64_t row = available_rows[y];
                    if (!row) {
                        continue;
                    }
                    const int x_distance = distance - std::abs(y - anchor_y);
                    if (x_distance == 0) {
                        if (row & anchor_bit) {
                            available_rows[y] &= ~anchor_bit;
                            positions.push_back({static_cast<std::uint64_t>(anchor_x), static_cast<std::uint64_t>(y)});
                            if (positions.size() == quantity) {
                                return;
                            }
                        }
                    } else {
                        const int left_x = anchor_x - x_distance;
                        if (left_x >= 0 && left_x < width) {
                            const std::uint64_t bit = std::uint64_t{1} << left_x;
                            if (available_rows[y] & bit) {
                                available_rows[y] &= ~bit;
                                positions.push_back(
                                    {static_cast<std::uint64_t>(left_x), static_cast<std::uint64_t>(y)}
                                );
                                if (positions.size() == quantity) {
                                    return;
                                }
                            }
                        }
                        const int right_x = anchor_x + x_distance;
                        if (right_x >= 0 && right_x < width) {
                            const std::uint64_t bit = std::uint64_t{1} << right_x;
                            if (available_rows[y] & bit) {
                                available_rows[y] &= ~bit;
                                positions.push_back(
                                    {static_cast<std::uint64_t>(right_x), static_cast<std::uint64_t>(y)}
                                );
                                if (positions.size() == quantity) {
                                    return;
                                }
                            }
                        }
                    }
                }
            }
        }

    } // namespace

    std::optional<std::span<const Position>> plan(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::space::Definition &definition,
        Position anchor,
        Kind kind,
        std::uint64_t quantity,
        std::optional<Position> ignored_location,
        serakki::random::State &random,
        Scratch &scratch
    ) {
        auto &positions = scratch.positions;
        auto &available_rows = scratch.available_rows;
        positions.clear();
        if (quantity == 0) {
            return std::span<const Position>{};
        }

        const std::uint64_t free_count =
            space.empty_count +
            (ignored_location && serakki::space::contains(definition, ignored_location->x, ignored_location->y) ? 1ULL
                                                                                                                : 0ULL);
        if (quantity > free_count) {
            return std::nullopt;
        }

        for (std::uint8_t y = 0; y < definition.height; ++y) {
            std::uint64_t occupied = space.occupied_rows[y];
            if (ignored_location && ignored_location->y == y) {
                occupied &= ~(std::uint64_t{1} << ignored_location->x);
            }
            available_rows[y] = definition.enabled_rows[y] & ~occupied;
        }

        positions.reserve(static_cast<std::size_t>(quantity));

        if (kind == Kind::drop) {
            /*
             * Clamping to the active Board subtracts the same distance from
             * every candidate on an axis, preserving order and ties.
             */
            const auto x = static_cast<int>(std::min(anchor.x, std::uint64_t{definition.width} - 1));
            const auto y = static_cast<int>(std::min(anchor.y, std::uint64_t{definition.height} - 1));
            collect_nearest(available_rows, definition.width, definition.height, x, y, quantity, positions);
            return std::span<const Position>{positions};
        }

        /*
         * The order of enabled cells maps seed draws to specific anchors.
         */
        const auto &enabled = definition.enabled_cells;
        for (std::uint64_t index = 0; index < quantity; ++index) {
            const auto draw = static_cast<std::size_t>(serakki::random::integer(random, 0, enabled.size(), true));
            const Position random_anchor = enabled[draw];
            collect_nearest(
                available_rows,
                definition.width,
                definition.height,
                static_cast<int>(random_anchor.x),
                static_cast<int>(random_anchor.y),
                index + 1,
                positions
            );
        }
        return std::span<const Position>{positions};
    }

} // namespace serakki::placement
