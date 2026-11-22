#include "runtime/service/runtime.hpp"

#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "runtime-index/schema/population.hpp"
#include "runtime-index/schema/population_count.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cstdint>
#include <cstdlib>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::Reach;
using neon::Selector;
using neon::SelectorKind;
using neon::kNoDef;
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

index::PopulationCount Runtime::count_population(
    const Selector &sel,
    Reach reach,
    serakki::board::location::Location origin,
    index::PopulationCount stop_at
) const noexcept {
    /* O(1) world-wide query ("spaces")! */
    if (reach == Reach::world) {
        switch (sel.kind) {
        case SelectorKind::any:
            return items_.count();
        case SelectorKind::item:
            return sel.target.found() ? population_.by_item[sel.target.idx] : 0;
        case SelectorKind::group:
            return sel.target.found() ? population_.by_group[sel.target.idx] : 0;
        }
        return 0;
    }
    return count_population_in_space(spaces_.find(origin.space), sel, reach, origin, stop_at);
}

index::PopulationCount Runtime::count_population_in_space(
    Slot sp_slot,
    const Selector &sel,
    Reach reach,
    serakki::board::location::Location origin,
    index::PopulationCount stop_at
) const noexcept {
    if (reach == Reach::world) return count_population(sel, reach, origin, stop_at);
    if (sp_slot == kNoSlot) return 0;
    const auto &sp = spaces_.rows[sp_slot];

    auto space_total = [&]() -> std::uint64_t {
        switch (sel.kind) {
        case SelectorKind::any:
            return sp.item_count;
        case SelectorKind::item:
            return sel.target.found() ? sp.count_by_item[sel.target.idx] : 0;
        case SelectorKind::group:
            return sel.target.found() ? sp.count_by_group[sel.target.idx] : 0;
        }
        return 0;
    };

    /* O(1) board-wide query ("any") and O(1) empty-board early-out! */
    const index::PopulationCount total = space_total();
    if (reach == Reach::board || total == 0) return total;

    if (reach == Reach::self) {
        if (origin.x >= sp.width || origin.y >= sp.height) return 0;
        const DefIdx def = sp.cell_defs[static_cast<std::size_t>(origin.y) * sp.width + origin.x];
        return (def != kNoDef && config_.matches(def, sel)) ? 1 : 0;
    }
    if (reach == Reach::away) {
        if (origin.x >= sp.width || origin.y >= sp.height) return total;
        const DefIdx def = sp.cell_defs[static_cast<std::size_t>(origin.y) * sp.width + origin.x];
        return total - ((def != kNoDef && config_.matches(def, sel)) ? 1 : 0);
    }

    /* Bitboard Chebyshev neighborhood: close (1), near-close (1..2), near (2). */
    const int radius = (reach == Reach::adjacent) ? 1 : 2;
    const int cx = static_cast<int>(origin.x);
    const int cy = static_cast<int>(origin.y);
    const int y0 = std::max(0, cy - radius);
    const int y1 = std::min(static_cast<int>(sp.height) - 1, cy + radius);
    const int x0 = std::max(0, cx - radius);
    const int x1 = std::min(static_cast<int>(sp.width) - 1, cx + radius);
    if (x0 > x1 || y0 > y1) return 0;

    /* Precompute full horizontal bitmask [x0..x1]. */
    const std::uint64_t full_xmask =
        (x1 - x0 == 63) ? ~std::uint64_t{0} : (((std::uint64_t{1} << (x1 - x0 + 1)) - 1) << x0);
    /* For Reach::two, inner rows |dy| <= 1 only accept |dx| == 2. */
    std::uint64_t ring2_inner_xmask = 0;
    if (reach == Reach::two) {
        if (cx - 2 >= 0) ring2_inner_xmask |= (std::uint64_t{1} << (cx - 2));
        if (cx + 2 < sp.width) ring2_inner_xmask |= (std::uint64_t{1} << (cx + 2));
    }

    index::PopulationCount count = 0;
    for (int y = y0; y <= y1; ++y) {
        const int dy = std::abs(y - cy);
        std::uint64_t xmask = (reach == Reach::two && dy < 2) ? ring2_inner_xmask : full_xmask;
        if (dy == 0 && reach != Reach::two && cx >= 0 && cx < sp.width) {
            xmask &= ~(std::uint64_t{1} << cx);
        }
        std::uint64_t bits = sp.occupied_rows[y] & xmask;
        if (!bits) continue;

        if (sel.kind == SelectorKind::any) {
            count += static_cast<std::uint64_t>(std::popcount(bits));
            if (count >= stop_at) return count;
            continue;
        }

        const DefIdx *row_defs = sp.cell_defs.data() + static_cast<std::size_t>(y) * sp.width;
        if (sel.kind == SelectorKind::item) {
            const DefIdx want = sel.target.idx;
            while (bits) {
                const int x = std::countr_zero(bits);
                bits &= bits - 1;
                if (row_defs[x] == want) {
                    if (++count >= stop_at) return count;
                }
            }
        } else {
            while (bits) {
                const int x = std::countr_zero(bits);
                bits &= bits - 1;
                if (config_.matches(row_defs[x], sel)) {
                    if (++count >= stop_at) return count;
                }
            }
        }
    }
    return count;
}

}
