#include "runtime/service/runtime.hpp"

#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::Selector;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::slot::Slot;

Slot Runtime::occupant_at(Slot space_slot, serakki::location::Coordinate x, serakki::location::Coordinate y) const noexcept {
    const auto &sp = spaces_.rows[space_slot];
    if (x >= sp.width || y >= sp.height) return kNoSlot;
    return sp.cells[static_cast<std::size_t>(y) * sp.width + x];
}

bool Runtime::cell_matches(Slot space_slot, serakki::location::Coordinate x, serakki::location::Coordinate y, const Selector &sel) const noexcept {
    const auto &sp = spaces_.rows[space_slot];
    if (x >= sp.width || y >= sp.height) return false;
    const DefIdx def = sp.cell_defs[static_cast<std::size_t>(y) * sp.width + x];
    return def != kNoDef && config_.matches(def, sel);
}

void Runtime::place_item_in_grid(Slot s) {
    const Slot sp_slot = items_.space_slots[s];
    if (sp_slot == kNoSlot) return;
    auto &sp = spaces_.rows[sp_slot];
    const auto &loc = items_.locations[s];
    if (loc.x < sp.width && loc.y < sp.height) {
        const std::size_t idx = static_cast<std::size_t>(loc.y) * sp.width + loc.x;
        sp.cells[idx] = s;
        sp.cell_defs[idx] = items_.definitions[s];
        const std::uint64_t bit = std::uint64_t{1} << loc.x;
        if ((sp.occupied_rows[loc.y] & bit) == 0) {
            sp.occupied_rows[loc.y] |= bit;
            if (config_.space(sp.active_def).enabled_rows[loc.y] & bit) --sp.empty_count;
        }
    }
}

void Runtime::remove_item_from_grid(Slot s) {
    const Slot sp_slot = items_.space_slots[s];
    if (sp_slot == kNoSlot) return;
    auto &sp = spaces_.rows[sp_slot];
    const auto &loc = items_.locations[s];
    if (loc.x < sp.width && loc.y < sp.height) {
        const std::size_t idx = static_cast<std::size_t>(loc.y) * sp.width + loc.x;
        if (sp.cells[idx] == s) {
            sp.cells[idx] = kNoSlot;
            sp.cell_defs[idx] = kNoDef;
            const std::uint64_t bit = std::uint64_t{1} << loc.x;
            sp.occupied_rows[loc.y] &= ~bit;
            if (config_.space(sp.active_def).enabled_rows[loc.y] & bit) ++sp.empty_count;
        }
    }
}

void Runtime::rebuild_space_grid(Slot space_slot) {
    auto &sp = spaces_.rows[space_slot];
    const auto &def = config_.space(sp.active_def);
    sp.width = def.width;
    sp.height = def.height;
    sp.occupied_rows.fill(0);
    const std::size_t ncells = static_cast<std::size_t>(def.width) * def.height;
    sp.cells.assign(ncells, kNoSlot);
    sp.cell_defs.assign(ncells, kNoDef);
    sp.empty_count = static_cast<std::uint32_t>(def.enabled_cells.size());
    for (Slot s = sp.item_head; s != kNoSlot; s = items_.next_in_space[s]) {
        place_item_in_grid(s);
    }
}

void Runtime::swap_item_cells(Slot a, Slot b) {
    remove_item_from_grid(a);
    remove_item_from_grid(b);
    std::swap(items_.locations[a], items_.locations[b]);
    place_item_in_grid(a);
    place_item_in_grid(b);
}

}
