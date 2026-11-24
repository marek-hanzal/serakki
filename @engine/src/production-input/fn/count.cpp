#include "production-input/fn/count.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "production-input/fn/reach.hpp"
#include "query/schema/reach.hpp"
#include "recipe/schema/input.hpp"
#include "selector/fn/matches.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <memory>
#include <span>
#include <stdexcept>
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

    std::uint64_t count(const Session &session, Slot owner_slot, const serakki::recipe::Input &request) {
        const auto &items = session.items;
        const auto origin = items.locations[owner_slot];
        const Slot space_slot = items.space_slots[owner_slot];
        if (space_slot == kNoSlot) {
            throw std::logic_error("Live Production owner lost its Space.");
        }
        const auto &space = session.spaces.rows[space_slot];
        const std::span definitions{session.config->items.entries};

        auto eligible = [&](Slot item_slot) noexcept {
            return item_slot != owner_slot && items.holds[item_slot] == 0 &&
                   serakki::selector::matches(
                       definitions,
                       items.definitions[item_slot],
                       request.selector_kind,
                       request.selector_idx
                   );
        };

        const Reach reach = request.reach;
        std::uint64_t available = 0;
        if (reach == Reach::board || reach == Reach::away) {
            for (Slot item_slot = space.item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                if (!eligible(item_slot)) {
                    continue;
                }
                if (reach != Reach::board && !within_reach(reach, distance(origin, items.locations[item_slot]))) {
                    continue;
                }
                if (++available == request.quantity) {
                    return available;
                }
            }
            return available;
        }

        if (reach == Reach::self) {
            return 0;
        }
        const int radius = (reach == Reach::adjacent) ? 1 : 2;
        const int origin_x = static_cast<int>(origin.x);
        const int origin_y = static_cast<int>(origin.y);
        const int first_y = std::max(0, origin_y - radius);
        const int last_y = std::min(static_cast<int>(space.height) - 1, origin_y + radius);
        const int first_x = std::max(0, origin_x - radius);
        const int last_x = std::min(static_cast<int>(space.width) - 1, origin_x + radius);
        for (int y = first_y; y <= last_y; ++y) {
            const std::uint64_t row = space.occupied_rows[y];
            if (!row) {
                continue;
            }
            const Slot *cells = space.cells.data() + static_cast<std::size_t>(y) * space.width;
            const int y_distance = std::abs(y - origin_y);
            for (int x = first_x; x <= last_x; ++x) {
                if ((row & (std::uint64_t{1} << x)) == 0) {
                    continue;
                }
                const auto candidate_distance = static_cast<std::uint8_t>(std::max(std::abs(x - origin_x), y_distance));
                if (!within_reach(reach, candidate_distance)) {
                    continue;
                }
                const Slot occupant = cells[x];
                if (occupant != kNoSlot && eligible(occupant) && ++available == request.quantity) {
                    return available;
                }
            }
        }
        return available;
    }

} // namespace serakki::production::input
