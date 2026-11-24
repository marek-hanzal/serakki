#include "outcome-plan/fn/candidates.hpp"

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/items.hpp"
#include "location/schema/coordinate.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/rank.hpp"
#include "query/schema/reach.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"

#include <algorithm>
#include <compare>
#include <tuple>
#include <vector>

namespace serakki::outcome::plan {

    using BoardLocation = serakki::board::location::Location;
    using serakki::slot::Slot;

    namespace {

        serakki::location::Coordinate distance(const BoardLocation &origin, const BoardLocation &candidate) noexcept {
            const auto horizontal = origin.x > candidate.x ? origin.x - candidate.x : candidate.x - origin.x;
            const auto vertical = origin.y > candidate.y ? origin.y - candidate.y : candidate.y - origin.y;
            return std::max(horizontal, vertical);
        }

        bool matches(serakki::query::Reach reach, serakki::location::Coordinate distance_from_origin) noexcept {
            using serakki::query::Reach;
            switch (reach) {
            case Reach::board:
                return true;
            case Reach::self:
                return distance_from_origin == 0;
            case Reach::adjacent:
                return distance_from_origin == 1;
            case Reach::adjacent_or_two:
                return distance_from_origin == 1 || distance_from_origin == 2;
            case Reach::two:
                return distance_from_origin == 2;
            case Reach::away:
                return distance_from_origin > 0;
            case Reach::world:
                return true;
            }
            return false;
        }

    } // namespace

    void candidates(
        const serakki::session::Session &session,
        const BoardLocation &origin,
        definition::Index item_idx,
        query::Reach reach,
        std::vector<OrderCandidate> &output
    ) {
        const Slot space_slot = serakki::space::find(session.spaces, origin.space);
        if (space_slot == slot::kNoSlot) {
            return;
        }

        const auto &items = session.items;
        std::vector<Rank> ranked;
        for (Slot slot = session.spaces.rows[space_slot].item_head; slot != slot::kNoSlot;
             slot = session.items.next_in_space[slot]) {
            if (items.definitions[slot] != item_idx) {
                continue;
            }
            const BoardLocation location = items.locations[slot];
            if (reach != serakki::query::Reach::world && origin.space != location.space) {
                continue;
            }
            const auto distance_from_origin = distance(origin, location);
            if (!matches(reach, distance_from_origin)) {
                continue;
            }
            ranked.push_back({distance_from_origin, {items.ids[slot], item_idx, location}});
        }

        std::ranges::sort(ranked, [](const Rank &left, const Rank &right) {
            const auto &first = left.candidate;
            const auto &second = right.candidate;
            return std::tie(left.distance, first.location.y, first.location.x, first.id) <
                   std::tie(right.distance, second.location.y, second.location.x, second.id);
        });
        for (const auto &entry : ranked) {
            output.push_back(entry.candidate);
        }
    }

} // namespace serakki::outcome::plan
