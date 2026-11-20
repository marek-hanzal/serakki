#include "world/service/world.hpp"

#include <bit>

namespace serakki::inline next {
    World::World(Journal &journal, const Config &config)
        : journal_(journal), config_(config), index_(journal), clock_(journal), places_(journal), pools_(journal),
          free_(journal), order_cursor_(journal), items_order_(journal), spaces_order_(journal), jobs_order_(journal),
          atmospheres_order_(journal), item_core_(journal), item_cell_(journal), item_revision_(journal),
          item_hold_(journal), item_job_(journal), item_order_key_(journal), item_links_(journal),
          item_counters_(journal), item_timers_(journal), owned_spaces_(journal), board_order_(journal),
          board_links_(journal), unsettled_(journal), counters_(journal), timers_(journal),
          spaces_(journal), space_links_(journal), owned_links_(journal), root_spaces_(journal), atmospheres_(journal),
          atmosphere_links_(journal), job_core_(journal), job_clock_(journal), job_links_(journal), grid_(journal),
          occupancy_(journal), definition_population_(journal), group_population_(journal),
          space_definition_population_(journal), space_group_population_(journal), definition_lines_(journal),
          held_lines_(journal) {
        definition_population_.reserve(config.items().size());
        group_population_.reserve(config.group_count());
        root_spaces_.reserve(config.spaces().size());
        for (auto *column : {&items_order_, &spaces_order_, &jobs_order_, &atmospheres_order_})
            column->reserve(1);
        clock_.reserve(1);
        places_.reserve(1);
        pools_.reserve(1);
        free_.reserve(1);
        order_cursor_.reserve(1);
        for (auto *column : {&items_order_, &spaces_order_, &jobs_order_, &atmospheres_order_})
            journal_.set(*column, 0, Order{});
        journal_.set(free_, 0, Free{});
        journal_.commit();
    }

    void World::append(Column<Links> &links, Column<Order> &order, std::uint32_t list, std::uint32_t row) {
        auto entry = order[list];
        journal_.set(links, row, Links{entry.tail, no_row});
        if (entry.tail == no_row)
            entry.head = row;
        else
            journal_.set(links, entry.tail, Links{links[entry.tail].previous, row});
        entry.tail = row;
        ++entry.count;
        journal_.set(order, list, entry);
    }

    void World::unlink(Column<Links> &links, Column<Order> &order, std::uint32_t list, std::uint32_t row) {
        const auto link = links[row];
        auto entry = order[list];
        if (link.previous == no_row)
            entry.head = link.next;
        else
            journal_.set(links, link.previous, Links{links[link.previous].previous, link.next});
        if (link.next == no_row)
            entry.tail = link.previous;
        else
            journal_.set(links, link.next, Links{link.previous, links[link.next].next});
        --entry.count;
        journal_.set(order, list, entry);
    }

    void World::update_clock(const Clock &clock) {
        update(clock_, 0, clock);
    }

    void World::request_admission(bool pending) {
        auto clock = clock_[0];
        clock.admission_pending = pending;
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
        auto free = free_[0];
        std::uint32_t row = free.space;
        if (row != no_row) {
            free.space = space_links_[row].next;
            journal_.set(free_, 0, free);
        } else {
            auto pools = pools_[0];
            row = pools.space_rows++;
            journal_.set(pools_, 0, pools);
            for (auto *column : {&space_links_, &owned_links_, &atmosphere_links_})
                column->reserve(pools.space_rows);
            board_order_.reserve(pools.space_rows);
            unsettled_.reserve(pools.space_rows);
            spaces_.reserve(pools.space_rows);
            atmospheres_.reserve(pools.space_rows);
            // The grid bound keeps every Board cell index within u32.
            grid_.reserve(std::uint64_t{pools.space_rows} * 4096);
            occupancy_.reserve(std::uint64_t{pools.space_rows} * 64);
            space_definition_population_.reserve(std::uint64_t{pools.space_rows} * config_.items().size());
            definition_lines_.reserve(std::uint64_t{pools.space_rows} * config_.items().size() * 64);
            held_lines_.reserve(std::uint64_t{pools.space_rows} * 64);
            space_group_population_.reserve(std::uint64_t{pools.space_rows} * config_.group_count());
        }
        journal_.set(spaces_, row, space);
        journal_.set(board_order_, row, Order{});
        update(unsettled_, row, std::uint8_t{0});
        append(space_links_, spaces_order_, 0, row);
        index_.insert(space.id, {IdentityRole::space, row});
        if (space.owner == 0) {
            const auto definition = config_.space(space.creating);
            if (definition != absent_slot)
                journal_.set(root_spaces_, definition, row + 1);
        } else if (index_.find(space.owner).role == IdentityRole::item)
            own_space(row);
        return row;
    }

    void World::own_space(std::uint32_t row) {
        append(owned_links_, owned_spaces_, index_.find(spaces_[row].owner).row, row);
    }

    void World::retire_space(std::uint32_t row) {
        SK_ASSERT(board_order_[row].count == 0);
        // An unsettled Board's occupancy rows may keep bits of stacked Items; a reused row starts settled and empty.
        if (unsettled_[row] != 0) {
            const auto definitions = static_cast<std::uint32_t>(config_.items().size());
            for (std::uint32_t line = 0; line < 64; ++line) {
                update(held_lines_, row * 64 + line, std::uint64_t{0});
                for (std::uint32_t definition = 0; definition < definitions; ++definition)
                    update(definition_lines_, (row * definitions + definition) * 64 + line, std::uint64_t{0});
            }
        }
        const auto space = spaces_[row];
        set_atmosphere(row, {});
        unlink(space_links_, spaces_order_, 0, row);
        index_.erase(space.id);
        if (space.owner == 0) {
            if (const auto definition = config_.space(space.creating);
                definition != absent_slot && root_spaces_[definition] == row + 1)
                journal_.set(root_spaces_, definition, 0u);
        } else if (const auto owner = index_.find(space.owner); owner.role == IdentityRole::item)
            unlink(owned_links_, owned_spaces_, owner.row, row);
        journal_.set(spaces_, row, SpaceRow{});
        auto free = free_[0];
        journal_.set(space_links_, row, Links{no_row, free.space});
        free.space = row;
        journal_.set(free_, 0, free);
    }

    void World::unsettle(std::uint32_t space) {
        update(unsettled_, space, std::uint8_t{1});
    }

    void World::rebuild_grid(std::uint32_t space) {
        update(unsettled_, space, std::uint8_t{0});
        const auto definitions = static_cast<std::uint32_t>(config_.items().size());
        for (std::uint32_t line = 0; line < 64; ++line) {
            for (auto bits = occupancy_[space * 64 + line]; bits != 0; bits &= bits - 1)
                journal_.set(grid_, (space * 64 + line) * 64 + static_cast<std::uint32_t>(std::countr_zero(bits)), 0u);
            update(occupancy_, space * 64 + line, std::uint64_t{0});
            update(held_lines_, space * 64 + line, std::uint64_t{0});
            for (std::uint32_t definition = 0; definition < definitions; ++definition)
                update(definition_lines_, (space * definitions + definition) * 64 + line, std::uint64_t{0});
        }
        for (auto row = board_order_[space].head; row != no_row; row = board_links_[row].next)
            occupy(row, true);
    }

    void World::activate_space(std::uint32_t row, Uid definition) {
        auto space = spaces_[row];
        space.active = definition;
        journal_.set(spaces_, row, space);
    }

    void World::set_atmosphere(std::uint32_t space, const AtmosphereCell &atmosphere) {
        const auto previous = atmospheres_[space];
        if (previous.atmosphere == 0 && atmosphere.atmosphere == 0)
            return;
        if (previous.atmosphere == 0)
            append(atmosphere_links_, atmospheres_order_, 0, space);
        else if (atmosphere.atmosphere == 0)
            unlink(atmosphere_links_, atmospheres_order_, 0, space);
        journal_.set(atmospheres_, space, atmosphere);
    }

    std::uint32_t World::append_job(const JobCore &core, const JobClock &clock) {
        auto free = free_[0];
        std::uint32_t row = free.job;
        if (row != no_row) {
            free.job = job_links_[row].next;
            journal_.set(free_, 0, free);
        } else {
            auto pools = pools_[0];
            row = pools.job_rows++;
            journal_.set(pools_, 0, pools);
            job_core_.reserve(pools.job_rows);
            job_clock_.reserve(pools.job_rows);
            job_links_.reserve(pools.job_rows);
        }
        journal_.set(job_core_, row, core);
        journal_.set(job_clock_, row, clock);
        append(job_links_, jobs_order_, 0, row);
        index_.insert(core.id, {IdentityRole::job, row});
        if (const auto owner = index_.find(core.owner); owner.role == IdentityRole::item)
            journal_.set(item_job_, owner.row, core.id);
        return row;
    }

    void World::erase_job(std::uint32_t row) {
        const auto core = job_core_[row];
        unlink(job_links_, jobs_order_, 0, row);
        index_.erase(core.id);
        if (const auto owner = index_.find(core.owner); owner.role == IdentityRole::item && item_job_[owner.row] == core.id)
            journal_.set(item_job_, owner.row, Identity{0});
        journal_.set(job_core_, row, JobCore{});
        auto free = free_[0];
        journal_.set(job_links_, row, Links{no_row, free.job});
        free.job = row;
        journal_.set(free_, 0, free);
    }

    void World::write_job_clock(std::uint32_t row, std::uint64_t clock) {
        auto entry = job_clock_[row];
        entry.clock = clock;
        journal_.set(job_clock_, row, entry);
    }
} // namespace serakki::inline next
