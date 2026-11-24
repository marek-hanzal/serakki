/* long-file: 255 lines; one complete material allocation shares candidate order and reservations across inputs. */
#include "production-input/fn/match.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "production-input/fn/reach.hpp"
#include "production-input/schema/index.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/scratch.hpp"
#include "production-input/schema/source.hpp"
#include "query/schema/reach.hpp"
#include "recipe/schema/input.hpp"
#include "recipe/schema/recipe.hpp"
#include "selector/fn/matches.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"

#include <algorithm>
#include <compare>
#include <cstdint>
#include <cstdlib>
#include <limits>
#include <memory>
#include <numeric>
#include <optional>
#include <span>
#include <stdexcept>
#include <tuple>
#include <vector>

/*
 * The integer abs overload comes from cstdlib.
 */
// IWYU pragma: no_include <cmath>

namespace serakki::production::input {

    using serakki::query::Reach;
    using serakki::session::Session;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    namespace {

        /*
         * Assigns one more source to an incomplete input. When every candidate
         * is already assigned, a breadth-first search finds the shortest chain
         * of reassignments that can free a source while preserving other input counts.
         */
        bool augment(Index input, Scratch &scratch) {
            auto &request = scratch.requests[input];
            for (std::size_t offset = 0; offset < request.candidate_count; ++offset) {
                const std::uint32_t source = scratch.candidates[request.candidate_begin + offset];
                if (scratch.owners[source] == kAbsent) {
                    scratch.owners[source] = input;
                    ++request.assigned;
                    return true;
                }
            }

            if (scratch.stamp == std::numeric_limits<std::uint32_t>::max()) {
                for (auto &entry : scratch.requests) {
                    entry.visited_stamp = 0;
                }
                scratch.stamp = 0;
            }
            ++scratch.stamp;
            scratch.pending.clear();
            scratch.pending.push_back(input);
            request.visited_stamp = scratch.stamp;
            request.previous_request = kAbsent;
            for (std::size_t head = 0; head < scratch.pending.size(); ++head) {
                const Index current = scratch.pending[head];
                const auto &row = scratch.requests[current];
                for (std::size_t offset = 0; offset < row.candidate_count; ++offset) {
                    const std::uint32_t source = scratch.candidates[row.candidate_begin + offset];
                    const Index owner = scratch.owners[source];
                    if (owner == kAbsent) {
                        Index destination = current;
                        std::uint32_t available_source = source;
                        for (;;) {
                            scratch.owners[available_source] = destination;
                            const Index previous = scratch.requests[destination].previous_request;
                            if (previous == kAbsent) {
                                break;
                            }
                            available_source = scratch.requests[destination].through_source;
                            destination = previous;
                        }
                        ++scratch.requests[input].assigned;
                        return true;
                    }
                    if (scratch.requests[owner].visited_stamp != scratch.stamp) {
                        auto &next_request = scratch.requests[owner];
                        next_request.visited_stamp = scratch.stamp;
                        next_request.previous_request = current;
                        next_request.through_source = source;
                        scratch.pending.push_back(owner);
                    }
                }
            }
            return false;
        }

    } // namespace

    std::optional<Index> match(
        const Session &session,
        Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    ) {
        const auto &items = session.items;
        scratch.sources.clear();
        scratch.candidates.clear();
        scratch.requests.assign(recipe.materials.size(), {});
        if (recipe.materials.empty()) {
            return {};
        }

        const auto origin = items.locations[owner_slot];
        const Slot space_slot = items.space_slots[owner_slot];
        if (space_slot == kNoSlot) {
            throw std::logic_error("Live Production owner lost its Space.");
        }
        const auto &space = session.spaces.rows[space_slot];
        const std::span definitions{session.config->items.entries};

        /*
         * Inputs limited to nearby cells can collect every candidate from a
         * small square around the owner, independent of the Board population.
         */
        int max_radius = 0;
        for (const auto &material : recipe.materials) {
            if (material.reach == Reach::board || material.reach == Reach::away) {
                max_radius = 64;
                break;
            }
            if (material.reach == Reach::adjacent) {
                max_radius = std::max(max_radius, 1);
            } else if (material.reach == Reach::adjacent_or_two || material.reach == Reach::two) {
                max_radius = std::max(max_radius, 2);
            }
        }

        if (max_radius <= 2 && max_radius > 0) {
            const int origin_x = static_cast<int>(origin.x);
            const int origin_y = static_cast<int>(origin.y);
            const int first_y = std::max(0, origin_y - max_radius);
            const int last_y = std::min(static_cast<int>(space.height) - 1, origin_y + max_radius);
            const int first_x = std::max(0, origin_x - max_radius);
            const int last_x = std::min(static_cast<int>(space.width) - 1, origin_x + max_radius);
            for (int y = first_y; y <= last_y; ++y) {
                const std::uint64_t row = space.occupied_rows[y];
                if (!row) {
                    continue;
                }
                const Slot *cells = space.cells.data() + static_cast<std::size_t>(y) * space.width;
                for (int x = first_x; x <= last_x; ++x) {
                    if ((row & (std::uint64_t{1} << x)) == 0) {
                        continue;
                    }
                    const Slot item_slot = cells[x];
                    if (item_slot == kNoSlot || item_slot == owner_slot || items.holds[item_slot] != 0) {
                        continue;
                    }
                    const auto candidate_distance =
                        static_cast<std::uint8_t>(std::max(std::abs(x - origin_x), std::abs(y - origin_y)));
                    scratch.sources.push_back(
                        {
                            item_slot,
                            items.ids[item_slot],
                            items.definitions[item_slot],
                            static_cast<std::uint8_t>(x),
                            static_cast<std::uint8_t>(y),
                            candidate_distance,
                        }
                    );
                }
            }
        } else if (max_radius > 0) {
            scratch.sources.reserve(space.item_count);
            for (Slot item_slot = space.item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                if (item_slot == owner_slot || items.holds[item_slot] != 0) {
                    continue;
                }
                const auto location = items.locations[item_slot];
                scratch.sources.push_back(
                    {
                        item_slot,
                        items.ids[item_slot],
                        items.definitions[item_slot],
                        static_cast<std::uint8_t>(location.x),
                        static_cast<std::uint8_t>(location.y),
                        distance(origin, location),
                    }
                );
            }
        }

        std::ranges::sort(scratch.sources, [](const Source &left, const Source &right) {
            return std::tie(left.distance, left.y, left.x, left.id) <
                   std::tie(right.distance, right.y, right.x, right.id);
        });

        for (Index input = 0; input < recipe.materials.size(); ++input) {
            const auto &material = recipe.materials[input];
            auto &request = scratch.requests[input];
            request.candidate_begin = scratch.candidates.size();
            request.quantity = material.quantity;
            for (std::uint32_t source_index = 0; source_index < scratch.sources.size(); ++source_index) {
                const auto &source = scratch.sources[source_index];
                if (within_reach(material.reach, source.distance) && serakki::selector::matches(
                                                                         definitions,
                                                                         source.definition,
                                                                         material.selector_kind,
                                                                         material.selector_idx
                                                                     )) {
                    scratch.candidates.push_back(source_index);
                }
            }
            request.candidate_count = scratch.candidates.size() - request.candidate_begin;
        }

        scratch.owners.assign(scratch.sources.size(), kAbsent);
        scratch.order.resize(scratch.requests.size());
        std::iota(scratch.order.begin(), scratch.order.end(), Index{0});
        std::ranges::sort(scratch.order, [&](Index left, Index right) {
            return scratch.requests[left].candidate_count < scratch.requests[right].candidate_count ||
                   (scratch.requests[left].candidate_count == scratch.requests[right].candidate_count && left < right);
        });

        scratch.pending.reserve(scratch.requests.size());
        for (Index input : scratch.order) {
            while (scratch.requests[input].assigned < scratch.requests[input].quantity) {
                if (!augment(input, scratch)) {
                    break;
                }
            }
        }
        for (Index input = 0; input < scratch.requests.size(); ++input) {
            if (scratch.requests[input].assigned != scratch.requests[input].quantity) {
                return input;
            }
        }
        return {};
    }

} // namespace serakki::production::input
