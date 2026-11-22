#include "runtime/service/runtime.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "runtime-index/schema/population.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoSlot;
using serakki::slot::Slot;

void Runtime::inc_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    ++population_.by_item[def_idx];
    const auto &groups = config_.item(def_idx).sorted_group_idxs;
    for (DefIdx g : groups) ++population_.by_group[g];
    if (space_slot != kNoSlot) {
        auto &sp = spaces_.rows[space_slot];
        ++sp.count_by_item[def_idx];
        for (DefIdx g : groups) ++sp.count_by_group[g];
    }
}

void Runtime::dec_pop_counts(Slot space_slot, DefIdx def_idx) noexcept {
    --population_.by_item[def_idx];
    const auto &groups = config_.item(def_idx).sorted_group_idxs;
    for (DefIdx g : groups) --population_.by_group[g];
    if (space_slot != kNoSlot) {
        auto &sp = spaces_.rows[space_slot];
        --sp.count_by_item[def_idx];
        for (DefIdx g : groups) --sp.count_by_group[g];
    }
}

}
