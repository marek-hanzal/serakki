#include "world/service/world_read.hpp"


namespace serakki::inline next {
    std::optional<World::CounterCell> WorldRead::counter(std::uint32_t item, Uid uid) const noexcept {
        const auto run = get(world_->item_counters_, item);
        std::uint32_t low = 0, high = run.count;
        while (low < high) {
            const auto middle = low + (high - low) / 2;
            if (get(world_->counters_, run.first + middle).uid < uid)
                low = middle + 1;
            else
                high = middle;
        }
        if (low == run.count)
            return std::nullopt;
        const auto cell = get(world_->counters_, run.first + low);
        return cell.uid == uid ? std::optional{cell} : std::nullopt;
    }

    Uid WorldRead::space_definition(Identity space) const noexcept {
        const auto row = space_row(space);
        return row == no_row ? Uid{0} : this->space(row).active;
    }

    Identity WorldRead::root_space(Uid definition) const noexcept {
        const auto slot = config().space(definition);
        if (slot == absent_slot)
            return 0;
        const auto row = get(world_->root_spaces_, slot);
        return row == 0 ? Identity{0} : space(row - 1).id;
    }

    void WorldRead::board(std::uint32_t space, std::vector<std::uint32_t> &rows) const {
        rows.clear();
        for (const auto row : members(space))
            rows.push_back(row);
    }
} // namespace serakki::inline next
