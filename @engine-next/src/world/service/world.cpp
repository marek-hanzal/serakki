#include "world/service/world.hpp"

namespace serakki::inline next {
    World::World(Journal &journal, const Config &config)
        : journal_(journal), config_(config), index_(journal), clock_(journal), places_(journal), pools_(journal),
          items_order_(journal), spaces_order_(journal), jobs_order_(journal), atmospheres_order_(journal),
          item_core_(journal), item_cell_(journal), item_revision_(journal), item_hold_(journal),
          item_links_(journal), item_counters_(journal), item_timers_(journal), counters_(journal), timers_(journal),
          spaces_(journal), space_links_(journal), atmospheres_(journal), atmosphere_links_(journal),
          job_core_(journal), job_clock_(journal), job_links_(journal), grid_(journal), occupancy_(journal) {
        for (auto *column : {&items_order_, &spaces_order_, &jobs_order_, &atmospheres_order_})
            column->reserve(1);
        clock_.reserve(1);
        places_.reserve(1);
        pools_.reserve(1);
        for (auto *column : {&items_order_, &spaces_order_, &jobs_order_, &atmospheres_order_})
            journal_.set(*column, 0, Order{});
        journal_.commit();
    }

    void World::append(Column<Links> &links, Column<Order> &order, std::uint32_t row) {
        auto list = order[0];
        journal_.set(links, row, Links{list.tail, no_row});
        if (list.tail == no_row)
            list.head = row;
        else
            journal_.set(links, list.tail, Links{links[list.tail].previous, row});
        list.tail = row;
        ++list.count;
        journal_.set(order, 0, list);
    }

    void World::update_clock(const Clock &clock) {
        update(clock_, 0, clock);
    }

    void World::update_places(const Places &places) {
        update(places_, 0, places);
    }

    void World::navigate(Identity space) {
        SK_ASSERT(index_.find(space).role == IdentityRole::space);
        update(places_, 0, Places{space, places_[0].previous});
    }

    void World::settle_previous(Identity original) {
        const auto places = places_[0];
        if (original != 0 && original != places.current && index_.find(original).role == IdentityRole::space)
            update(places_, 0, Places{places.current, original});
    }

    std::uint32_t World::append_space(const SpaceRow &space) {
        auto pools = pools_[0];
        const auto row = pools.space_rows++;
        journal_.set(pools_, 0, pools);
        for (auto *column : {&space_links_, &atmosphere_links_})
            column->reserve(pools.space_rows);
        spaces_.reserve(pools.space_rows);
        atmospheres_.reserve(pools.space_rows);
        // The grid bound keeps every Board cell index within u32.
        grid_.reserve(std::uint64_t{pools.space_rows} * 4096);
        occupancy_.reserve(std::uint64_t{pools.space_rows} * 64);
        journal_.set(spaces_, row, space);
        append(space_links_, spaces_order_, row);
        index_.insert(space.id, {IdentityRole::space, row});
        return row;
    }

    std::uint32_t World::place_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                    std::uint32_t counters, std::uint32_t timers) {
        auto pools = pools_[0];
        const auto row = pools.item_rows++;
        for (auto *column : {&item_revision_, &item_hold_})
            column->reserve(pools.item_rows);
        for (auto *column : {&item_counters_, &item_timers_})
            column->reserve(pools.item_rows);
        item_core_.reserve(pools.item_rows);
        item_cell_.reserve(pools.item_rows);
        item_links_.reserve(pools.item_rows);
        counters_.reserve(std::uint64_t{pools.counter_cells} + counters);
        timers_.reserve(std::uint64_t{pools.timer_cells} + timers);
        journal_.set(item_core_, row, core);
        journal_.set(item_cell_, row, cell);
        journal_.set(item_revision_, row, revision);
        journal_.set(item_hold_, row, hold);
        journal_.set(item_counters_, row, Run{pools.counter_cells, counters});
        journal_.set(item_timers_, row, Run{pools.timer_cells, timers});
        pools.counter_cells += counters;
        pools.timer_cells += timers;
        journal_.set(pools_, 0, pools);
        append(item_links_, items_order_, row);
        index_.insert(core.id, {IdentityRole::item, row});
        if (cell.x < 64 && cell.y < 64) {
            const auto line = core.space * 64 + cell.y;
            journal_.set(grid_, line * 64 + cell.x, row + 1);
            journal_.set(occupancy_, line, occupancy_[line] | std::uint64_t{1} << cell.x);
        }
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
            place_item({id, item.uid, space}, {x, y, counters != 0, timers != 0}, revision, 0, counters, timers);
        auto counter = item_counters_[row].first;
        for (const auto &value : item.counters)
            journal_.set(counters_, counter++, CounterCell{value.uid, value.value, value.bounds});
        auto timer = item_timers_[row].first;
        for (const auto &interval : item.intervals)
            journal_.set(timers_, timer++, TimerCell{interval.uid, interval.period_ms});
        return row;
    }

    std::uint32_t World::append_job(const JobCore &core, const JobClock &clock) {
        auto pools = pools_[0];
        const auto row = pools.job_rows++;
        journal_.set(pools_, 0, pools);
        job_core_.reserve(pools.job_rows);
        job_clock_.reserve(pools.job_rows);
        job_links_.reserve(pools.job_rows);
        journal_.set(job_core_, row, core);
        journal_.set(job_clock_, row, clock);
        append(job_links_, jobs_order_, row);
        index_.insert(core.id, {IdentityRole::job, row});
        return row;
    }

    void World::append_atmosphere(std::uint32_t space, const AtmosphereCell &atmosphere) {
        journal_.set(atmospheres_, space, atmosphere);
        append(atmosphere_links_, atmospheres_order_, space);
    }

    std::uint32_t World::space_row(Identity space) const noexcept {
        const auto entry = index_.find(space);
        return entry.role == IdentityRole::space ? entry.row : no_row;
    }

    Uid World::space_definition(Identity space) const noexcept {
        const auto row = space_row(space);
        return row == no_row ? Uid{0} : spaces_[row].active;
    }

    Identity World::root_space(Uid definition) const noexcept {
        for (const auto row : spaces())
            if (spaces_[row].owner == 0 && spaces_[row].creating == definition)
                return spaces_[row].id;
        return 0;
    }
} // namespace serakki::inline next
