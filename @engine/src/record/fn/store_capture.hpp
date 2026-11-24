#pragma once

#include "item-state/schema/item_state.hpp"
#include "record/schema/records.hpp"

#include <cstdint>
#include <utility>
#include <vector>

namespace serakki::record {

    /*
     * Keeps an Item snapshot available until command publication. The
     * returned index follows the capture even if later effects retire the Item.
     */
    [[nodiscard]] inline std::uint32_t store_capture(Records &records, serakki::item::state::ItemState item) {
        const auto index = static_cast<std::uint32_t>(records.captures.size());
        records.captures.push_back(std::move(item));
        return index;
    }

} // namespace serakki::record
