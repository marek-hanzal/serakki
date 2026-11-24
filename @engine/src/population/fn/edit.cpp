#include "population/fn/edit.hpp"

#include "definition/schema/index.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "population/schema/population.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"

#include <bit>
#include <vector>

namespace serakki::population {

    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void increment(
        serakki::population::Population &population,
        serakki::space::Spaces &spaces,
        const serakki::item::Catalog &catalog,
        Slot space_slot,
        definition::Index def_idx
    ) noexcept {
        ++population.by_item[def_idx];
        auto *board = space_slot == kNoSlot ? nullptr : &spaces.rows[space_slot];
        if (board) {
            ++board->count_by_item[def_idx];
        }
        for (auto mask = catalog.entries[def_idx].groups.mask; mask != 0; mask &= mask - 1) {
            const auto group_index = static_cast<definition::Index>(std::countr_zero(mask));
            ++population.by_group[group_index];
            if (board) {
                ++board->count_by_group[group_index];
            }
        }
    }

    void decrement(
        serakki::population::Population &population,
        serakki::space::Spaces &spaces,
        const serakki::item::Catalog &catalog,
        Slot space_slot,
        definition::Index def_idx
    ) noexcept {
        --population.by_item[def_idx];
        auto *board = space_slot == kNoSlot ? nullptr : &spaces.rows[space_slot];
        if (board) {
            --board->count_by_item[def_idx];
        }
        for (auto mask = catalog.entries[def_idx].groups.mask; mask != 0; mask &= mask - 1) {
            const auto group_index = static_cast<definition::Index>(std::countr_zero(mask));
            --population.by_group[group_index];
            if (board) {
                --board->count_by_group[group_index];
            }
        }
    }

} // namespace serakki::population
