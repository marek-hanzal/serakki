#pragma once

#include "view/schema/view.hpp"
#include "world/service/world_read.hpp"

#include <optional>
#include <vector>

// Studio's reads of the World: plain records with no Condition, material or
// operand evaluation, so they never fail once their request is admitted.
namespace serakki::inline next {
    // Which Items `read_instances` lists: requested ids in World order, else one
    // Board's members, else every Item; definition filters apply to all three.
    struct InstanceFilter {
        std::optional<std::vector<Identity>> item_ids;
        std::optional<Uid> item_uid;
        std::optional<std::vector<Uid>> item_uids;
        std::optional<Identity> space;
    };

    [[nodiscard]] Instances read_instances(const WorldRead &read, const InstanceFilter &filter);
    [[nodiscard]] BoardText read_board_text(const WorldRead &read, Identity space);
    // An Item with every Item, Job and Space instance nested in its Inventories, or none.
    [[nodiscard]] std::optional<ItemInspection> inspect_item(const WorldRead &read, Identity item);
} // namespace serakki::inline next
