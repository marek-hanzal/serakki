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

    std::uint64_t WorldRead::job_remaining(std::uint32_t row) const noexcept {
        const auto clock = job_clock(row);
        const auto &config = this->config();
        if (config.recipes()[config.recipe(job_core(row).production)].run_while != 0)
            return clock.clock;
        const auto timeline = this->clock().timeline;
        return clock.clock > timeline ? clock.clock - timeline : 0;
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

    std::uint32_t WorldRead::scanned_occupant(std::uint32_t space, std::uint32_t x, std::uint32_t y) const noexcept {
        std::uint32_t found = no_row;
        for (const auto row : members(space))
            if (const auto cell = item_cell(row); cell.x == x && cell.y == y)
                found = row;
        return found;
    }

    std::uint64_t WorldRead::scanned_line(std::uint32_t space, std::uint32_t y) const noexcept {
        std::uint64_t line = 0;
        for (const auto row : members(space))
            if (const auto cell = item_cell(row); cell.y == y && cell.x < 64)
                line |= std::uint64_t{1} << cell.x;
        return line;
    }

    void WorldRead::board(std::uint32_t space, std::vector<std::uint32_t> &rows) const {
        rows.clear();
        for (const auto row : members(space))
            rows.push_back(row);
    }
} // namespace serakki::inline next
