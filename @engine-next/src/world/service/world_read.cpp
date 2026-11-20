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
        for (const auto row : spaces())
            if (const auto entry = space(row); entry.owner == 0 && entry.creating == definition)
                return entry.id;
        return 0;
    }
} // namespace serakki::inline next
