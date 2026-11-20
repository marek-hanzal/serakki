// long-file: 258 lines; one owner: the World's Item writers, which keep the grid, Board lists, populations and occupancy rows consistent with each other.
#include "world/service/world.hpp"

namespace serakki::inline next {
    // Puts an Item on its Board grid or takes it off; a cell outside the 64×64
    // storage never enters the grid.
    void World::occupy(std::uint32_t row, bool taken) {
        const auto core = item_core_[row];
        const auto cell = item_cell_[row];
        if (cell.x >= 64 || cell.y >= 64)
            return;
        const auto line = core.space * 64 + cell.y;
        const auto bit = std::uint64_t{1} << cell.x;
        const auto kind = (core.space * static_cast<std::uint32_t>(config_.items().size()) + core.definition) * 64 + cell.y;
        const bool held = item_hold_[row] != 0;
        if (taken) {
            journal_.set(grid_, line * 64 + cell.x, row + 1);
            journal_.set(occupancy_, line, occupancy_[line] | bit);
            journal_.set(definition_lines_, kind, definition_lines_[kind] | bit);
            if (held)
                journal_.set(held_lines_, line, held_lines_[line] | bit);
        } else if (grid_[line * 64 + cell.x] == row + 1) {
            journal_.set(grid_, line * 64 + cell.x, 0u);
            journal_.set(occupancy_, line, occupancy_[line] & ~bit);
            journal_.set(definition_lines_, kind, definition_lines_[kind] & ~bit);
            if (held)
                journal_.set(held_lines_, line, held_lines_[line] & ~bit);
        }
    }

    std::uint32_t World::place_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                    std::uint32_t counters, std::uint32_t timers) {
        auto free = free_[0];
        std::uint32_t row = free.item;
        auto pools = pools_[0];
        if (row != no_row) {
            free.item = item_links_[row].next;
            journal_.set(free_, 0, free);
        } else {
            row = pools.item_rows++;
            for (auto *column : {&item_revision_, &item_hold_, &item_job_})
                column->reserve(pools.item_rows);
            for (auto *column : {&item_counters_, &item_timers_})
                column->reserve(pools.item_rows);
            item_core_.reserve(pools.item_rows);
            item_cell_.reserve(pools.item_rows);
            item_order_key_.reserve(pools.item_rows);
            item_links_.reserve(pools.item_rows);
            board_links_.reserve(pools.item_rows);
            owned_spaces_.reserve(pools.item_rows);
        }
        counters_.reserve(std::uint64_t{pools.counter_cells} + counters);
        timers_.reserve(std::uint64_t{pools.timer_cells} + timers);
        journal_.set(item_core_, row, core);
        journal_.set(item_cell_, row, cell);
        journal_.set(item_revision_, row, revision);
        journal_.set(item_hold_, row, hold);
        journal_.set(item_job_, row, Identity{0});
        journal_.set(item_order_key_, row, order_cursor_[0]);
        journal_.set(order_cursor_, 0, order_cursor_[0] + 1);
        journal_.set(item_counters_, row, Run{pools.counter_cells, counters});
        journal_.set(item_timers_, row, Run{pools.timer_cells, timers});
        journal_.set(owned_spaces_, row, Order{});
        pools.counter_cells += counters;
        pools.timer_cells += timers;
        journal_.set(pools_, 0, pools);
        append(item_links_, items_order_, 0, row);
        index_.insert(core.id, {IdentityRole::item, row});
        journal_.set(definition_population_, core.definition, definition_population_[core.definition] + 1);
        for (const auto group : config_.items()[core.definition].groups)
            journal_.set(group_population_, group, group_population_[group] + 1);
        join_board(row);
        occupy(row, true);
        return row;
    }

    std::uint32_t World::append_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                     std::span<const CounterCell> counters, std::span<const TimerCell> timers) {
        const auto row = place_item(core, cell, revision, hold, static_cast<std::uint32_t>(counters.size()),
                                    static_cast<std::uint32_t>(timers.size()));
        auto counter = item_counters_[row].first;
        for (const auto &value : counters)
            journal_.set(counters_, counter++, value);
        auto timer = item_timers_[row].first;
        for (const auto &value : timers)
            journal_.set(timers_, timer++, value);
        return row;
    }

    std::uint32_t World::birth(std::uint32_t definition, std::uint32_t space, std::uint8_t x, std::uint8_t y,
                               Identity id, Identity revision) {
        const auto &item = config_.items()[definition];
        const auto counters = static_cast<std::uint32_t>(item.counters.size());
        const auto timers = static_cast<std::uint32_t>(item.intervals.size());
        const auto row =
            place_item({id, definition, space}, {x, y, counters != 0, timers != 0}, revision, 0, counters, timers);
        auto counter = item_counters_[row].first;
        for (const auto &value : item.counters)
            journal_.set(counters_, counter++, CounterCell{value.uid, value.value, value.bounds});
        auto timer = item_timers_[row].first;
        for (const auto &interval : item.intervals)
            journal_.set(timers_, timer++, TimerCell{interval.uid, clock_[0].timeline + interval.period_ms});
        return row;
    }

    // Board order is order key order; a fresh key always joins at the tail.
    void World::join_board(std::uint32_t row) {
        const auto space = item_core_[row].space;
        const auto key = item_order_key_[row];
        auto after = board_order_[space].tail;
        while (after != no_row && item_order_key_[after] > key)
            after = board_links_[after].previous;
        count_member(row, true);
        if (after == board_order_[space].tail) {
            append(board_links_, board_order_, space, row);
            return;
        }
        auto list = board_order_[space];
        const auto before = after == no_row ? list.head : board_links_[after].next;
        journal_.set(board_links_, row, Links{after, before});
        journal_.set(board_links_, before, Links{row, board_links_[before].next});
        if (after == no_row)
            list.head = row;
        else
            journal_.set(board_links_, after, Links{board_links_[after].previous, row});
        ++list.count;
        journal_.set(board_order_, space, list);
    }

    void World::leave_board(std::uint32_t row) {
        count_member(row, false);
        unlink(board_links_, board_order_, item_core_[row].space, row);
    }

    void World::count_member(std::uint32_t row, bool joined) {
        const auto core = item_core_[row];
        const auto step = joined ? 1u : ~0u;
        const auto definitions = static_cast<std::uint32_t>(config_.items().size());
        const auto cell = core.space * definitions + core.definition;
        journal_.set(space_definition_population_, cell, space_definition_population_[cell] + step);
        for (const auto group : config_.items()[core.definition].groups) {
            const auto slot = core.space * config_.group_count() + group;
            journal_.set(space_group_population_, slot, space_group_population_[slot] + step);
        }
    }

    void World::retire_item(std::uint32_t row) {
        const auto core = item_core_[row];
        occupy(row, false);
        leave_board(row);
        unlink(item_links_, items_order_, 0, row);
        index_.erase(core.id);
        journal_.set(definition_population_, core.definition, definition_population_[core.definition] - 1);
        for (const auto group : config_.items()[core.definition].groups)
            journal_.set(group_population_, group, group_population_[group] - 1);
        journal_.set(item_core_, row, ItemCore{});
        journal_.set(item_hold_, row, Identity{0});
        journal_.set(item_job_, row, Identity{0});
        auto free = free_[0];
        journal_.set(item_links_, row, Links{no_row, free.item});
        free.item = row;
        journal_.set(free_, 0, free);
    }

    void World::relocate_item(std::uint32_t row, std::uint32_t space, std::uint8_t x, std::uint8_t y,
                              Identity revision) {
        occupy(row, false);
        auto core = item_core_[row];
        auto cell = item_cell_[row];
        const bool moved = core.space != space;
        if (moved)
            leave_board(row);
        core.space = space;
        cell.x = x;
        cell.y = y;
        journal_.set(item_core_, row, core);
        journal_.set(item_cell_, row, cell);
        journal_.set(item_revision_, row, revision);
        if (moved)
            join_board(row);
        occupy(row, true);
    }

    void World::swap_items(std::uint32_t first, std::uint32_t second, Identity first_revision,
                           Identity second_revision) {
        occupy(first, false);
        occupy(second, false);
        const auto cell = item_cell_[first], other = item_cell_[second];
        journal_.set(item_cell_, first, ItemCell{other.x, other.y, cell.has_counters, cell.has_schedule});
        journal_.set(item_cell_, second, ItemCell{cell.x, cell.y, other.has_counters, other.has_schedule});
        journal_.set(item_revision_, first, first_revision);
        journal_.set(item_revision_, second, second_revision);
        occupy(first, true);
        occupy(second, true);
    }

    void World::revise_item(std::uint32_t row, Identity revision) {
        journal_.set(item_revision_, row, revision);
    }

    void World::hold_item(std::uint32_t row, Identity hold) {
        const bool was = item_hold_[row] != 0;
        update(item_hold_, row, hold);
        const auto cell = item_cell_[row];
        if (was == (hold != 0) || cell.x >= 64 || cell.y >= 64)
            return;
        const auto line = item_core_[row].space * 64 + cell.y;
        if (grid_[line * 64 + cell.x] == row + 1)
            journal_.set(held_lines_, line, held_lines_[line] ^ (std::uint64_t{1} << cell.x));
    }

    void World::write_counter(std::uint32_t row, std::uint32_t index, CounterValue value) {
        const auto cell = item_counters_[row].first + index;
        auto counter = counters_[cell];
        counter.value = value;
        journal_.set(counters_, cell, counter);
    }

    // A new membership moves the Item's run to the pool end in UID order.
    void World::put_counter(std::uint32_t row, const CounterCell &counter) {
        const auto run = item_counters_[row];
        for (std::uint32_t index = 0; index < run.count; ++index)
            if (counters_[run.first + index].uid == counter.uid) {
                journal_.set(counters_, run.first + index, counter);
                return;
            }
        auto pools = pools_[0];
        counters_.reserve(std::uint64_t{pools.counter_cells} + run.count + 1);
        const auto first = pools.counter_cells;
        std::uint32_t written = 0;
        bool placed = false;
        for (std::uint32_t index = 0; index < run.count; ++index) {
            const auto existing = counters_[run.first + index];
            if (!placed && counter.uid < existing.uid) {
                journal_.set(counters_, first + written++, counter);
                placed = true;
            }
            journal_.set(counters_, first + written++, existing);
        }
        if (!placed)
            journal_.set(counters_, first + written++, counter);
        pools.counter_cells += written;
        journal_.set(pools_, 0, pools);
        journal_.set(item_counters_, row, Run{first, written});
        auto cell = item_cell_[row];
        if (!cell.has_counters) {
            cell.has_counters = true;
            journal_.set(item_cell_, row, cell);
        }
    }

    void World::write_timer(std::uint32_t row, std::uint32_t index, std::uint64_t deadline) {
        const auto cell = item_timers_[row].first + index;
        auto timer = timers_[cell];
        timer.deadline = deadline;
        journal_.set(timers_, cell, timer);
    }
} // namespace serakki::inline next
