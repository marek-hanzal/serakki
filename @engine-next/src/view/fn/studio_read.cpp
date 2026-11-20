#include "view/fn/studio_read.hpp"

#include "checkpoint/fn/world_image.hpp"
#include "view/fn/item_view.hpp"

#include <algorithm>
#include <boost/unordered/unordered_flat_set.hpp>

namespace serakki::inline next {
    namespace {
        Instance instance(const WorldRead &read, std::uint32_t row) {
            auto item = capture_item(read, row, false);
            Instance result{item.id, item.revision, item.item_uid, item.location};
            if (item.schedule)
                result.schedule.value = std::move(*item.schedule);
            return result;
        }
    } // namespace

    Instances read_instances(const WorldRead &read, const InstanceFilter &filter) {
        const auto &items = read.config().items();
        const auto keep = [&](std::uint32_t row) {
            const auto uid = items[read.item_core(row).definition].uid;
            return (!filter.item_uid || uid == *filter.item_uid) &&
                   (!filter.item_uids || std::ranges::contains(*filter.item_uids, uid));
        };
        Instances result;
        if (filter.item_ids) {
            boost::unordered_flat_set<Identity> seen;
            std::vector<std::uint32_t> rows;
            for (const auto id : *filter.item_ids) {
                if (!seen.insert(id).second)
                    continue;
                const auto row = read.item_row(id);
                if (row == no_row)
                    result.missing_item_ids.push_back(id);
                else if (!filter.space || read.space(read.item_core(row).space).id == *filter.space)
                    rows.push_back(row);
            }
            // World order is placement order, which order keys follow.
            std::ranges::sort(rows, {}, [&](std::uint32_t row) { return read.item_order_key(row); });
            for (const auto row : rows)
                if (keep(row))
                    result.instances.push_back(instance(read, row));
        } else if (filter.space) {
            if (const auto space = read.space_row(*filter.space); space != no_row)
                for (const auto row : read.members(space))
                    if (keep(row))
                        result.instances.push_back(instance(read, row));
        } else
            for (const auto row : read.items())
                if (keep(row))
                    result.instances.push_back(instance(read, row));
        return result;
    }

    BoardText read_board_text(const WorldRead &read, Identity space) {
        const auto row = read.space_row(space);
        if (row == no_row)
            return MissingBoardText{space};
        const auto &config = read.config();
        const auto active = read.space(row).active;
        const auto &definition = config.spaces()[config.space(active)];
        ReadyBoardText text{space, active, read.places().current == space, definition.width, definition.height};
        for (const auto &cell : definition.source->mask)
            text.mask.push_back({cell.x, cell.y});
        for (const auto member : read.members(row)) {
            const auto cell = read.item_cell(member);
            text.items.push_back(
                {read.item_core(member).id, config.items()[read.item_core(member).definition].uid, {cell.x, cell.y}}
            );
        }
        return text;
    }

    std::optional<ItemInspection> inspect_item(const WorldRead &read, Identity item) {
        const auto selected = read.item_row(item);
        if (selected == no_row)
            return std::nullopt;
        boost::unordered_flat_set<Identity> roots{item};
        for (bool grown = true; grown;) {
            grown = false;
            for (const auto space : read.spaces())
                if (roots.contains(read.space(space).owner))
                    for (const auto member : read.members(space))
                        grown |= roots.insert(read.item_core(member).id).second;
        }
        ItemInspection inspection{capture_item(read, selected, true)};
        for (const auto row : read.items())
            if (const auto id = read.item_core(row).id; id != item && roots.contains(id))
                inspection.inventory_root_items.push_back(capture_item(read, row, true));
        for (const auto row : read.jobs())
            if (const auto core = read.job_core(row); roots.contains(core.owner))
                inspection.jobs.push_back(
                    {core.id, core.owner, core.production, read.job_clock(row).duration_ms, read.job_remaining(row)}
                );
        for (const auto row : read.spaces())
            if (const auto space = read.space(row); roots.contains(space.owner))
                inspection.owned_inventory_spaces.push_back({space.owner, space.creating, space.id, space.active});
        return inspection;
    }
} // namespace serakki::inline next
