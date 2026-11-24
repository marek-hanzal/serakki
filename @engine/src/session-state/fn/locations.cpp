#include "session-state/fn/locations.hpp"

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "session-state/fn/find.hpp"
#include "session-state/schema/issue.hpp"
#include "session-state/schema/role.hpp"
#include "session-state/schema/state.hpp"
#include "space-state/schema/space_state.hpp"
#include "space/fn/contains.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace serakki::session::state {

    namespace {

        constexpr std::size_t kNoConflict = std::numeric_limits<std::size_t>::max();

    }

    void locations(const State &state, const space::Catalog &spaces, const Roles &roles, std::vector<Issue> &issues) {
        struct Cell {
            /* Row of the first Item in this cell, in snapshot order. */
            std::size_t first_item;

            /* Index into conflicts once a second Item occupies the cell. */
            std::size_t conflict_index = kNoConflict;
        };

        struct Conflict {
            /* First Item's snapshot row gives the diagnostic its location and order. */
            std::size_t first_item;
            std::vector<identity::Identity> item_ids;
        };

        auto hash_location = [](const board::location::Location &location) noexcept {
            return std::hash<std::uint64_t>{}(
                location.space ^ (location.x * 0x9e3779b97f4a7c15ULL) ^ (location.y * 0xbf58476d1ce4e5b9ULL)
            );
        };
        std::unordered_map<board::location::Location, Cell, decltype(hash_location)> cells;
        std::vector<Conflict> conflicts;
        for (std::size_t item_index = 0; item_index < state.items.size(); ++item_index) {
            const auto &item = state.items[item_index];
            const auto &location = item.location;
            const auto [cell, inserted] = cells.emplace(location, Cell{item_index});
            if (!inserted) {
                auto &entry = cell->second;
                if (entry.conflict_index == kNoConflict) {
                    entry.conflict_index = conflicts.size();
                    conflicts.push_back({entry.first_item, {state.items[entry.first_item].id, item.id}});
                } else {
                    conflicts[entry.conflict_index].item_ids.push_back(item.id);
                }
            }
            const auto space_row = find(roles, location.space, Role::Kind::space);
            if (!space_row) {
                throw error::make(error::WireErrorCode::invalid_runtime, "Item Space is not initialized.");
            }
            const definition::Index active_definition = space::find(spaces, state.spaces[*space_row].active_def);
            if (active_definition == definition::kNoIndex ||
                !space::contains(spaces.entries[active_definition], location.x, location.y)) {
                issues.emplace_back(LocationIssue{item.id, location});
            }
        }
        std::ranges::sort(conflicts, {}, &Conflict::first_item);
        for (auto &conflict : conflicts) {
            issues.emplace_back(
                OccupiedLocationIssue{std::move(conflict.item_ids), state.items[conflict.first_item].location}
            );
        }
    }

} // namespace serakki::session::state
