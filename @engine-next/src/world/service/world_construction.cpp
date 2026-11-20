#include "world/service/world.hpp"

namespace serakki::inline next {
    namespace {
        // Refusal codes of construction (`EngineErrorCode`).
        constexpr std::uint32_t invalid_runtime = 0x00020001, item_not_found = 0x00060002;
    } // namespace

    std::expected<Identity, Failure> World::initialize_space(std::uint32_t definition, IdentityIssuer &issuer) {
        const auto &space = config_.spaces()[definition];
        const auto id = issuer.issue();
        auto pools = pools_[0];
        const auto row = pools.space_rows++;
        journal_.set(pools_, 0, pools);
        reserve_spaces(pools.space_rows);
        journal_.set(spaces_, row, SpaceRow{id, 0, space.uid, space.uid});
        append(space_links_, spaces_order_, row);
        index_.insert(id, {IdentityRole::space, row});
        if (space.board_faulty)
            return std::unexpected{BareFailure{invalid_runtime}};
        for (const auto &spawn : space.board) {
            const auto item = issuer.issue();
            if (spawn.item == absent_slot) {
                FailureFields fields;
                fields.item_uid = spawn.item_uid;
                return std::unexpected{ReferencedFailure{item_not_found, std::move(fields)}};
            }
            const auto revision = issuer.issue();
            if (spawn.x > 255 || spawn.y > 255 || config_.items()[spawn.item].birth_faulty)
                return std::unexpected{BareFailure{invalid_runtime}};
            birth(spawn.item, row, static_cast<std::uint8_t>(spawn.x), static_cast<std::uint8_t>(spawn.y), item,
                  revision);
        }
        return id;
    }

    void World::birth(std::uint32_t definition, std::uint32_t space, std::uint8_t x, std::uint8_t y, Identity id,
                      Identity revision) {
        const auto &item = config_.items()[definition];
        auto pools = pools_[0];
        const auto row = pools.item_rows++;
        reserve_items(pools.item_rows);
        const auto counters = static_cast<std::uint32_t>(item.counters.size());
        const auto timers = static_cast<std::uint32_t>(item.intervals.size());
        journal_.set(item_core_, row, ItemCore{id, item.uid, space});
        journal_.set(item_cell_, row, ItemCell{x, y, counters != 0, timers != 0});
        journal_.set(item_revision_, row, revision);
        journal_.set(item_hold_, row, Identity{0});
        journal_.set(item_counters_, row, Run{pools.counter_cells, counters});
        journal_.set(item_timers_, row, Run{pools.timer_cells, timers});
        counters_.reserve(pools.counter_cells + counters);
        for (const auto &counter : item.counters)
            journal_.set(counters_, pools.counter_cells++, CounterCell{counter.uid, counter.value, counter.bounds});
        timers_.reserve(pools.timer_cells + timers);
        for (const auto &interval : item.intervals)
            journal_.set(timers_, pools.timer_cells++, TimerCell{interval.uid, interval.period_ms});
        journal_.set(pools_, 0, pools);
        append(item_links_, items_order_, row);
        index_.insert(id, {IdentityRole::item, row});
        if (x < 64 && y < 64) {
            journal_.set(grid_, space * 4096 + y * 64u + x, row + 1);
            journal_.set(occupancy_, space * 64 + y, occupancy_[space * 64 + y] | std::uint64_t{1} << x);
        }
    }
} // namespace serakki::inline next
