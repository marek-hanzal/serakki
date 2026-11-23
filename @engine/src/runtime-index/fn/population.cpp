#include "runtime/service/runtime.hpp"
#include "config/schema/config.hpp"
#include "group/schema/membership.hpp"
#include "kernel/types.hpp"
#include "runtime-index/schema/population.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <bit>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoSlot;
using serakki::slot::Slot;

void Runtime::inc_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    ++population_.by_item[def_idx];
    auto *board = space_slot == kNoSlot ? nullptr : &spaces_.rows[space_slot];
    if (board) ++board->count_by_item[def_idx];
    for (auto mask = config_.items.entries[def_idx].groups.mask; mask != 0; mask &= mask - 1) {
        const auto group_index = static_cast<DefIdx>(std::countr_zero(mask));
        ++population_.by_group[group_index];
        if (board) ++board->count_by_group[group_index];
    }
}

void Runtime::dec_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    --population_.by_item[def_idx];
    auto *board = space_slot == kNoSlot ? nullptr : &spaces_.rows[space_slot];
    if (board) --board->count_by_item[def_idx];
    for (auto mask = config_.items.entries[def_idx].groups.mask; mask != 0; mask &= mask - 1) {
        const auto group_index = static_cast<DefIdx>(std::countr_zero(mask));
        --population_.by_group[group_index];
        if (board) --board->count_by_group[group_index];
    }
}

}
