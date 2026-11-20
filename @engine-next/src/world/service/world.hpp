#pragma once

#include "config/service/config.hpp"
#include "identity/schema/identity.hpp"
#include "journal/service/journal.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"
#include "world/service/identity_index.hpp"

#include <cstdint>
#include <span>

// The canonical World: plain journaled columns addressed by dense rows, so every
// write is undoable and every read is one load. The canonical order of Items,
// Spaces, Jobs and atmospheres is a linked list in append order, never the row
// number. A Board is a 64×64 grid of Item rows plus one occupancy bit row per line.
// The World decides no gameplay: its writers keep the tables consistent and
// callers decide what to write.
namespace serakki::inline next {
    inline constexpr std::uint32_t no_row = ~std::uint32_t{0};

    class WorldRead;

    class World {
      public:
        struct ItemCore {
            Identity id = 0;
            // The Item definition slot; admitted Items always name a declared definition.
            std::uint32_t definition = 0;
            std::uint32_t space = no_row;
        };
        struct ItemCell {
            std::uint8_t x = 0, y = 0;
            // Persisted presence of the Counter and schedule records, even when empty.
            bool has_counters = false, has_schedule = false;
        };
        struct Links {
            std::uint32_t previous = no_row, next = no_row;
        };
        struct Run {
            std::uint32_t first = 0, count = 0;
        };
        struct CounterCell {
            Uid uid = 0;
            CounterValue value;
            CounterBounds bounds;
        };
        // An interval of an Item schedule and the timeline ms at which it next fires.
        struct TimerCell {
            Uid uid = 0;
            std::uint64_t deadline = 0;
        };
        struct SpaceRow {
            Identity id = 0, owner = 0;
            Uid creating = 0, active = 0;
        };
        struct JobCore {
            Identity id = 0, owner = 0;
            Uid production = 0;
        };
        // A Job with runWhile counts its remaining ms down on runnable steps; any
        // other Job keeps the timeline ms at which it becomes ready.
        struct JobClock {
            std::uint64_t duration_ms = 0, clock = 0;
        };
        struct AtmosphereCell {
            Uid atmosphere = 0, from = 0;
            double duration = 0, elapsed = 0;
        };
        struct Clock {
            GameTime time;
            Uid playlist = 0;
            bool entry_seen = false, cheats_ever_enabled = false, speed_up = false;
            // The persisted atmosphere map exists, even when it holds no Space.
            bool has_atmospheres = false;
            // Simulated ms since this session constructed or restored the World; never persisted.
            std::uint64_t timeline = 0;

            friend bool operator==(const Clock &, const Clock &) = default;
        };
        struct Places {
            Identity current = 0, previous = 0;

            friend bool operator==(const Places &, const Places &) = default;
        };

        World(Journal &journal, const Config &config);

        // Writers change only the cells whose value differs, so a command that
        // changes nothing leaves the journal untouched.
        void update_clock(const Clock &clock);
        void update_places(const Places &places);
        void navigate(Identity space);
        // A navigation away from a Space that still exists makes it the previous Space.
        void settle_previous(Identity original);
        // Appends rows at the end of their canonical order. An Item cell outside
        // the 64×64 Board storage stays off the grid for world admission to refuse.
        std::uint32_t append_space(const SpaceRow &space);
        std::uint32_t append_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                  std::span<const CounterCell> counters, std::span<const TimerCell> timers);
        // Appends a fresh Item of a definition with its default Counters and full interval periods.
        std::uint32_t birth(std::uint32_t definition, std::uint32_t space, std::uint8_t x, std::uint8_t y,
                            Identity id, Identity revision);
        std::uint32_t append_job(const JobCore &core, const JobClock &clock);
        // Gives a Space row its atmosphere override, appended to the atmosphere order.
        void append_atmosphere(std::uint32_t space, const AtmosphereCell &atmosphere);

        [[nodiscard]] const Config &config() const noexcept {
            return config_;
        }
        // Reads of the live World, or of the World as of an open savepoint mark.
        [[nodiscard]] WorldRead read() const noexcept;
        [[nodiscard]] WorldRead read(const Snapshot &snapshot) const noexcept;

      private:
        friend class WorldRead;

        struct Order {
            std::uint32_t head = no_row, tail = no_row, count = 0;
        };
        struct Pools {
            std::uint32_t item_rows = 0, space_rows = 0, job_rows = 0, counter_cells = 0, timer_cells = 0;
        };

        Journal &journal_;
        const Config &config_;
        IdentityIndex index_;
        Column<Clock> clock_;
        Column<Places> places_;
        Column<Pools> pools_;
        Column<Order> items_order_, spaces_order_, jobs_order_, atmospheres_order_;
        Column<ItemCore> item_core_;
        Column<ItemCell> item_cell_;
        Column<Identity> item_revision_, item_hold_;
        Column<Links> item_links_;
        Column<Run> item_counters_, item_timers_;
        Column<CounterCell> counters_;
        Column<TimerCell> timers_;
        Column<SpaceRow> spaces_;
        Column<Links> space_links_;
        Column<AtmosphereCell> atmospheres_;
        Column<Links> atmosphere_links_;
        Column<JobCore> job_core_;
        Column<JobClock> job_clock_;
        Column<Links> job_links_;
        // Board cells hold an Item row + 1; occupancy holds one bit per taken cell.
        Column<std::uint32_t> grid_;
        Column<std::uint64_t> occupancy_;
        Column<std::uint32_t> definition_population_, group_population_;

        template <class T> void update(Column<T> &column, std::uint32_t row, const T &value) {
            if (!(column[row] == value))
                journal_.set(column, row, value);
        }
        void append(Column<Links> &links, Column<Order> &order, std::uint32_t row);
        // Allocates an Item row with Counter and timer runs of the given lengths at the pool ends.
        std::uint32_t place_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                 std::uint32_t counters, std::uint32_t timers);
    };
} // namespace serakki::inline next
