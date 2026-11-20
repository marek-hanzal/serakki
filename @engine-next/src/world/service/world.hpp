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
// number. A Board is its member list in Board order, indexed by a 64×64 grid of
// Item rows and one occupancy bit row per line. An initial Board that may stack
// Items or leave the grid stays unsettled until admission: its reads scan the
// members and its grid is rebuilt then.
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
            // The command owes world admission before it commits; never persisted.
            bool admission_pending = false;
            // Simulated ms since this session constructed or restored the World; never persisted.
            std::uint64_t timeline = 0;

            friend bool operator==(const Clock &, const Clock &) = default;
        };
        struct Places {
            Identity current = 0, previous = 0;

            friend bool operator==(const Places &, const Places &) = default;
        };
        // Where a simulation step stands: entities with identities up to the cutoff
        // existed before it; in the interval phase, timer owners up to the frontier
        // have had their turn. Outside a step the phase is idle.
        struct Step {
            enum class Phase : std::uint8_t { idle, jobs, intervals };
            Phase phase = Phase::idle;
            Identity cutoff = 0, frontier = 0;
        };

        World(Journal &journal, const Config &config);

        // Writers change only the cells whose value differs where a value may
        // repeat, so a command that changes nothing leaves the journal untouched.
        // They keep the tables consistent and decide no gameplay.
        void update_clock(const Clock &clock);
        // Marks or settles the world admission the command owes; a refused attempt rolls the mark back.
        void request_admission(bool pending = true);
        void update_places(const Places &places);
        // The step frame is simulation bookkeeping outside the journal.
        void set_step(const Step &step) noexcept {
            step_ = step;
        }
        void navigate(Identity space);
        // A navigation away from a Space that still exists makes it the previous Space.
        void settle_previous(Identity original);

        // Appends a Space instance to the global order, its owner's owned order and,
        // without an owner, the root index of its creating definition.
        std::uint32_t append_space(const SpaceRow &space);
        // Links an owned Space into its owner's owned order once the owner exists,
        // as a restore does after importing Items.
        void own_space(std::uint32_t row);
        // Marks an unadmitted initial Board whose occupancy only its members tell.
        void unsettle(std::uint32_t space);
        // Rebuilds a Board's grid from its members, the last in Board order
        // winning a shared cell, after an initial Board was admitted; the Board settles.
        void rebuild_grid(std::uint32_t space);
        // Unlinks an emptied Space instance everywhere and drops its atmosphere override.
        void retire_space(std::uint32_t row);
        void activate_space(std::uint32_t row, Uid definition);
        // Installs or replaces a Space's atmosphere override; atmosphere 0 removes it.
        void set_atmosphere(std::uint32_t space, const AtmosphereCell &atmosphere);

        // Appends an Item at the end of the global order with a fresh order key. A
        // cell outside the 64×64 Board storage stays off the grid for world
        // admission to refuse.
        std::uint32_t append_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                  std::span<const CounterCell> counters, std::span<const TimerCell> timers);
        // Appends a fresh Item of a definition with its default Counters and full interval periods.
        std::uint32_t birth(std::uint32_t definition, std::uint32_t space, std::uint8_t x, std::uint8_t y,
                            Identity id, Identity revision);
        // Unlinks an Item from every table; its Job and owned Spaces are the caller's.
        void retire_item(std::uint32_t row);
        void relocate_item(std::uint32_t row, std::uint32_t space, std::uint8_t x, std::uint8_t y, Identity revision);
        void revise_item(std::uint32_t row, Identity revision);
        // Exchanges the cells of two Items on one Board and revises both.
        void swap_items(std::uint32_t first, std::uint32_t second, Identity first_revision, Identity second_revision);
        void hold_item(std::uint32_t row, Identity hold);
        // Writes the value of an Item's Counter at its UID-order index.
        void write_counter(std::uint32_t row, std::uint32_t index, CounterValue value);
        // Writes a whole Counter, adding the membership in UID order when absent.
        void put_counter(std::uint32_t row, const CounterCell &counter);
        void write_timer(std::uint32_t row, std::uint32_t index, std::uint64_t deadline);

        std::uint32_t append_job(const JobCore &core, const JobClock &clock);
        void erase_job(std::uint32_t row);
        void write_job_clock(std::uint32_t row, std::uint64_t clock);

        [[nodiscard]] const Config &config() const noexcept {
            return config_;
        }
        // Reads of the live World, or of the World as a snapshot found it: as of an
        // open savepoint mark or as the running command found it.
        [[nodiscard]] WorldRead read() const noexcept;
        [[nodiscard]] WorldRead read(const Snapshot &snapshot) const noexcept;

      private:
        friend class WorldRead;

        struct Order {
            std::uint32_t head = no_row, tail = no_row, count = 0;
        };
        // Rows ever allocated and the free row lists; pools of Counter and timer
        // cells grow at their ends.
        struct Pools {
            std::uint32_t item_rows = 0, space_rows = 0, job_rows = 0, counter_cells = 0, timer_cells = 0;
        };
        struct Free {
            std::uint32_t item = no_row, space = no_row, job = no_row;
        };

        Journal &journal_;
        const Config &config_;
        Step step_;
        IdentityIndex index_;
        Column<Clock> clock_;
        Column<Places> places_;
        Column<Pools> pools_;
        Column<Free> free_;
        // The next Item order key: Boards list their Items by it.
        Column<std::uint64_t> order_cursor_;
        Column<Order> items_order_, spaces_order_, jobs_order_, atmospheres_order_;
        Column<ItemCore> item_core_;
        Column<ItemCell> item_cell_;
        Column<Identity> item_revision_, item_hold_, item_job_;
        Column<std::uint64_t> item_order_key_;
        Column<Links> item_links_;
        // Each Board's members in Board order: the authority on what a Space holds,
        // even where an unadmitted initial Board stacks Items or leaves the grid.
        Column<Order> board_order_;
        Column<Links> board_links_;
        Column<std::uint8_t> unsettled_;
        Column<Run> item_counters_, item_timers_;
        Column<Order> owned_spaces_;
        Column<CounterCell> counters_;
        Column<TimerCell> timers_;
        Column<SpaceRow> spaces_;
        Column<Links> space_links_, owned_links_;
        // Root Space instance row + 1 per Space definition slot.
        Column<std::uint32_t> root_spaces_;
        Column<AtmosphereCell> atmospheres_;
        Column<Links> atmosphere_links_;
        Column<JobCore> job_core_;
        Column<JobClock> job_clock_;
        Column<Links> job_links_;
        // Board cells hold an Item row + 1; occupancy holds one bit per taken cell.
        Column<std::uint32_t> grid_;
        Column<std::uint64_t> occupancy_;
        Column<std::uint32_t> definition_population_, group_population_;
        // Board members by Space row and definition, and by Space row and declared Group.
        Column<std::uint32_t> space_definition_population_, space_group_population_;
        // Occupancy rows of each Space row by definition, and of its held Items; they
        // follow the grid, so only a settled Board's rows are exact.
        Column<std::uint64_t> definition_lines_, held_lines_;

        template <class T> void update(Column<T> &column, std::uint32_t row, const T &value) {
            if (!(column[row] == value))
                journal_.set(column, row, value);
        }
        void append(Column<Links> &links, Column<Order> &order, std::uint32_t list, std::uint32_t row);
        void unlink(Column<Links> &links, Column<Order> &order, std::uint32_t list, std::uint32_t row);
        void occupy(std::uint32_t row, bool taken);
        // Links an Item into its Board's members at its order key.
        void join_board(std::uint32_t row);
        // Takes an Item off its Board's member list.
        void leave_board(std::uint32_t row);
        void count_member(std::uint32_t row, bool joined);
        // Allocates an Item row with Counter and timer runs of the given lengths at the pool ends.
        std::uint32_t place_item(const ItemCore &core, ItemCell cell, Identity revision, Identity hold,
                                 std::uint32_t counters, std::uint32_t timers);
    };
} // namespace serakki::inline next
