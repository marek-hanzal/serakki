// long-file: 385 lines; one step search shares Board geometry and tie order across Wander, adjacent targets and BFS.
#include "routing/fn/next.hpp"

#include "board-location/schema/location.hpp"
#include "board/constant/max_dimension.hpp"
#include "board/schema/rows.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/lookup.hpp"
#include "contact/schema/match.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "grid-position/schema/position.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "random/fn/integer.hpp"
#include "routing/schema/queue_entry.hpp"
#include "routing/schema/scratch.hpp"
#include "routing/schema/step.hpp"
#include "selector/fn/matches.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <vector>

namespace serakki::routing {

    using serakki::definition::kNoIndex;
    using serakki::selector::Selector;
    using serakki::session::Session;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    namespace {

        /*
         * Packs a Board cell for the queue so the numeric order breaks target ties
         * in scan order, independent of the active Board width.
         */
        inline std::uint16_t pack_cell(std::uint64_t x, std::uint64_t y) noexcept {
            return static_cast<std::uint16_t>(y * board::kMaxDimension + x);
        }

        /*
         * Expands the saved first hop into the Board coordinates the executor needs.
         */
        inline serakki::grid::Position unpack_cell(std::uint16_t cell) noexcept {
            return {cell % board::kMaxDimension, cell / board::kMaxDimension};
        }

    } // namespace

    std::optional<Step> next(
        const Session &session,
        Slot source_slot,
        const std::optional<Selector> &target,
        serakki::random::State &random,
        Scratch &scratch
    ) {
        const auto &items = session.items;
        const Slot space_slot = items.space_slots[source_slot];
        if (space_slot == kNoSlot) {
            return {};
        }
        const auto &space = session.spaces.rows[space_slot];
        const auto &config = *session.config;
        const std::span definitions{config.items.entries};
        const auto &definition = config.spaces.entries[space.active_def];
        const serakki::board::location::Location origin = items.locations[source_slot];
        if (!serakki::space::contains(definition, origin.x, origin.y)) {
            return {};
        }

        const definition::Index source_def = items.definitions[source_slot];
        const int origin_x = static_cast<int>(origin.x);
        const int origin_y = static_cast<int>(origin.y);
        const int width = static_cast<int>(definition.width);
        const int height = static_cast<int>(definition.height);

        /*
         * Board counts rule out searching for a target when no other Item can match.
         */
        if (target) {
            std::uint32_t total = 0;
            switch (target->kind) {
            case serakki::selector::Kind::any:
                total = space.item_count;
                break;
            case serakki::selector::Kind::item:
                total = space.count_by_item[target->target.index];
                break;
            case serakki::selector::Kind::group:
                total = space.count_by_group[target->target.index];
                break;
            }
            const std::uint32_t source_match =
                serakki::selector::matches(definitions, source_def, target->kind, target->target.index) ? 1U : 0U;
            if (total <= source_match) {
                return {};
            }
        }

        /*
         * Checks the orthogonal neighbors needed for diagonal steps without
         * preparing the full Board's walkable rows.
         */
        auto cell_free_at = [&](int x, int y) noexcept -> bool {
            if (x < 0 || x >= width || y < 0 || y >= height) {
                return false;
            }
            const std::uint64_t bit = std::uint64_t{1} << x;
            if ((definition.enabled_rows[y] & bit) == 0) {
                return false;
            }
            std::uint64_t occupied = space.occupied_rows[y];
            if (y == origin_y) {
                occupied &= ~(std::uint64_t{1} << origin_x);
            }
            return (occupied & bit) == 0;
        };

        const bool origin_left_open = cell_free_at(origin_x - 1, origin_y);
        const bool origin_right_open = cell_free_at(origin_x + 1, origin_y);
        const bool origin_up_open = cell_free_at(origin_x, origin_y - 1);
        const bool origin_down_open = cell_free_at(origin_x, origin_y + 1);

        if (!target) {
            std::array<Step, 8> choices{};
            std::size_t count = 0;
            auto add_choice = [&](int x, int y, bool can_step) {
                if (!can_step || x < 0 || x >= width || y < 0 || y >= height) {
                    return;
                }
                const std::uint64_t bit = std::uint64_t{1} << x;
                if ((definition.enabled_rows[y] & bit) == 0) {
                    return;
                }
                if ((space.occupied_rows[y] & bit) == 0) {
                    choices[count++] = {{static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y)}, kNoSlot};
                    return;
                }
                const std::size_t cell_index = static_cast<std::size_t>(y) * width + x;
                const Slot occupant = space.cells[cell_index];
                if (occupant != kNoSlot && items.holds[occupant] == 0 &&
                    contact::lookup(config, source_def, space.cell_defs[cell_index]).kind !=
                        contact::Match::Kind::none) {
                    choices[count++] = {{static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y)}, occupant};
                }
            };

            /*
             * Visit rows, then columns so a random index names the same step for
             * a given Board and RNG state.
             */
            add_choice(origin_x - 1, origin_y - 1, origin_left_open && origin_up_open);
            add_choice(origin_x, origin_y - 1, true);
            add_choice(origin_x + 1, origin_y - 1, origin_right_open && origin_up_open);
            add_choice(origin_x - 1, origin_y, true);
            add_choice(origin_x + 1, origin_y, true);
            add_choice(origin_x - 1, origin_y + 1, origin_left_open && origin_down_open);
            add_choice(origin_x, origin_y + 1, true);
            add_choice(origin_x + 1, origin_y + 1, origin_right_open && origin_down_open);
            if (count == 0) {
                return {};
            }
            return choices[static_cast<std::size_t>(serakki::random::integer(random, 0, count, true))];
        }

        const Selector &selector = *target;
        /*
         * At distance one the first matching neighbor in scan order wins. No
         * farther target can beat it, so the search queue stays unused.
         */
        {
            auto adjacent_target = [&](int x, int y, bool can_step) -> std::optional<Step> {
                if (!can_step || x < 0 || x >= width || y < 0 || y >= height) {
                    return {};
                }
                const std::uint64_t bit = std::uint64_t{1} << x;
                if ((definition.enabled_rows[y] & bit) == 0) {
                    return {};
                }
                if ((space.occupied_rows[y] & bit) == 0) {
                    return {};
                }
                const std::size_t cell_index = static_cast<std::size_t>(y) * width + x;
                const definition::Index occupant_def = space.cell_defs[cell_index];
                if (occupant_def == kNoIndex ||
                    !serakki::selector::matches(definitions, occupant_def, selector.kind, selector.target.index)) {
                    return {};
                }
                const Slot occupant = space.cells[cell_index];
                if (occupant == kNoSlot || items.holds[occupant] != 0) {
                    return {};
                }
                return Step{{static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y)}, occupant};
            };
            if (auto step = adjacent_target(origin_x - 1, origin_y - 1, origin_left_open && origin_up_open)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x, origin_y - 1, true)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x + 1, origin_y - 1, origin_right_open && origin_up_open)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x - 1, origin_y, true)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x + 1, origin_y, true)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x - 1, origin_y + 1, origin_left_open && origin_down_open)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x, origin_y + 1, true)) {
                return step;
            }
            if (auto step = adjacent_target(origin_x + 1, origin_y + 1, origin_right_open && origin_down_open)) {
                return step;
            }
        }

        /*
         * The source cell is walkable for diagonal clearance during the search.
         * Other occupied cells can end a route if they match the target selector.
         */
        board::Rows free_rows;
        board::Rows visited_rows;
        board::Rows target_rows;
        for (int y = 0; y < height; ++y) {
            free_rows[y] = definition.enabled_rows[y] & ~space.occupied_rows[y];
            visited_rows[y] = 0;
            target_rows[y] = 0;
        }
        free_rows[origin_y] |= (std::uint64_t{1} << origin_x);

        bool has_target = false;
        if (selector.kind == serakki::selector::Kind::item) {
            const definition::Index target_def = selector.target.index;
            for (Slot item_slot = space.item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                if (item_slot == source_slot || items.definitions[item_slot] != target_def ||
                    items.holds[item_slot] != 0) {
                    continue;
                }
                const auto location = items.locations[item_slot];
                const std::uint64_t bit = std::uint64_t{1} << location.x;
                if (definition.enabled_rows[location.y] & bit) {
                    target_rows[location.y] |= bit;
                    has_target = true;
                }
            }
        } else {
            for (Slot item_slot = space.item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                if (item_slot == source_slot || items.holds[item_slot] != 0) {
                    continue;
                }
                if (!serakki::selector::matches(
                        definitions,
                        items.definitions[item_slot],
                        selector.kind,
                        selector.target.index
                    )) {
                    continue;
                }
                const auto location = items.locations[item_slot];
                const std::uint64_t bit = std::uint64_t{1} << location.x;
                if (definition.enabled_rows[location.y] & bit) {
                    target_rows[location.y] |= bit;
                    has_target = true;
                }
            }
        }
        if (!has_target) {
            return {};
        }

        /*
         * Seed the first layer in scan order to break ties between equally short
         * routes to the same target. The first arrival at a free cell wins.
         */
        visited_rows[origin_y] |= (std::uint64_t{1} << origin_x);
        auto &queue = scratch.queue;
        std::size_t head = 0;
        std::size_t tail = 0;
        auto seed = [&](int x, int y, bool can_step) {
            if (!can_step || x < 0 || x >= width || y < 0 || y >= height) {
                return;
            }
            const std::uint64_t bit = std::uint64_t{1} << x;
            if ((free_rows[y] & bit) == 0) {
                return;
            }
            visited_rows[y] |= bit;
            const std::uint16_t cell = pack_cell(static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y));
            queue[tail++] = {cell, cell};
        };
        seed(origin_x - 1, origin_y - 1, origin_left_open && origin_up_open);
        seed(origin_x, origin_y - 1, true);
        seed(origin_x + 1, origin_y - 1, origin_right_open && origin_up_open);
        seed(origin_x - 1, origin_y, true);
        seed(origin_x + 1, origin_y, true);
        seed(origin_x - 1, origin_y + 1, origin_left_open && origin_down_open);
        seed(origin_x, origin_y + 1, true);
        seed(origin_x + 1, origin_y + 1, origin_right_open && origin_down_open);

        while (head < tail) {
            const std::size_t layer_end = tail;
            bool found = false;
            std::uint16_t best_target = 0;
            std::uint16_t best_first_step = 0;

            while (head < layer_end) {
                const QueueEntry current = queue[head++];
                const auto position = unpack_cell(current.cell);
                const int current_x = static_cast<int>(position.x);
                const int current_y = static_cast<int>(position.y);
                const std::uint64_t row = free_rows[current_y];
                const bool left_open = (current_x > 0) && ((row & (std::uint64_t{1} << (current_x - 1))) != 0);
                const bool right_open = (current_x + 1 < width) && ((row & (std::uint64_t{1} << (current_x + 1))) != 0);
                const bool up_open =
                    (current_y > 0) && ((free_rows[current_y - 1] & (std::uint64_t{1} << current_x)) != 0);
                const bool down_open =
                    (current_y + 1 < height) && ((free_rows[current_y + 1] & (std::uint64_t{1} << current_x)) != 0);

                auto expand = [&](int x, int y, bool can_step) {
                    if (!can_step || x < 0 || x >= width || y < 0 || y >= height) {
                        return;
                    }
                    const std::uint64_t bit = std::uint64_t{1} << x;
                    if (visited_rows[y] & bit) {
                        return;
                    }
                    if (target_rows[y] & bit) {
                        const std::uint16_t cell =
                            pack_cell(static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y));
                        if (!found || cell < best_target) {
                            found = true;
                            best_target = cell;
                            best_first_step = current.first_step;
                        }
                        return;
                    }
                    if ((free_rows[y] & bit) == 0) {
                        return;
                    }
                    visited_rows[y] |= bit;
                    queue[tail++] = {
                        pack_cell(static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y)),
                        current.first_step,
                    };
                };

                expand(current_x - 1, current_y - 1, left_open && up_open);
                expand(current_x, current_y - 1, true);
                expand(current_x + 1, current_y - 1, right_open && up_open);
                expand(current_x - 1, current_y, true);
                expand(current_x + 1, current_y, true);
                expand(current_x - 1, current_y + 1, left_open && down_open);
                expand(current_x, current_y + 1, true);
                expand(current_x + 1, current_y + 1, right_open && down_open);
            }
            if (found) {
                return Step{unpack_cell(best_first_step), kNoSlot};
            }
        }
        return {};
    }

} // namespace serakki::routing
