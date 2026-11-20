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

    void World::reserve_spaces(std::uint32_t rows) {
        for (auto *column : {&space_links_, &atmosphere_links_})
            column->reserve(rows);
        spaces_.reserve(rows);
        atmospheres_.reserve(rows);
        grid_.reserve(rows * 4096);
        occupancy_.reserve(rows * 64);
    }

    void World::reserve_items(std::uint32_t rows) {
        item_core_.reserve(rows);
        item_cell_.reserve(rows);
        item_revision_.reserve(rows);
        item_hold_.reserve(rows);
        item_links_.reserve(rows);
        item_counters_.reserve(rows);
        item_timers_.reserve(rows);
    }

    void World::update_clock(const Clock &clock) {
        update(clock_, 0, clock);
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

    Uid World::space_definition(Identity space) const noexcept {
        const auto entry = index_.find(space);
        return entry.role == IdentityRole::space ? spaces_[entry.row].active : Uid{0};
    }

    Identity World::root_space(Uid definition) const noexcept {
        for (auto row = spaces_order_[0].head; row != no_row; row = space_links_[row].next)
            if (spaces_[row].owner == 0 && spaces_[row].creating == definition)
                return spaces_[row].id;
        return 0;
    }
} // namespace serakki::inline next
