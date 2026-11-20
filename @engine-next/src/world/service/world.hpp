#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/service/config.hpp"
#include "failure/schema/failure.hpp"
#include "identity/schema/identity.hpp"
#include "identity/service/identity_issuer.hpp"
#include "journal/service/journal.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"
#include "world/service/identity_index.hpp"

#include <cstdint>
#include <expected>

// The canonical World: plain journaled columns addressed by dense rows, so every
// write is undoable and every read is one load. Rows of Items, Spaces and Jobs
// are reused; their canonical order is a linked list (birth or initialization
// order), never the row number. A Board is a 64×64 grid of Item rows plus one
// occupancy bit row per line.
namespace serakki::inline next {
    inline constexpr std::uint32_t no_row = ~std::uint32_t{0};

    class World {
      public:
        struct ItemCore {
            Identity id = 0;
            Uid definition = 0;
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
        struct TimerCell {
            Uid uid = 0;
            std::uint64_t remaining_ms = 0;
        };
        struct SpaceRow {
            Identity id = 0, owner = 0;
            Uid creating = 0, active = 0;
        };
        struct JobCore {
            Identity id = 0, owner = 0;
            Uid production = 0;
        };
        struct JobClock {
            std::uint64_t duration_ms = 0, remaining_ms = 0;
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

            friend bool operator==(const Clock &, const Clock &) = default;
        };
        struct Places {
            Identity current = 0, previous = 0;

            friend bool operator==(const Places &, const Places &) = default;
        };
        struct Order {
            std::uint32_t head = no_row, tail = no_row, count = 0;
        };
        struct Pools {
            std::uint32_t item_rows = 0, space_rows = 0, job_rows = 0, counter_cells = 0, timer_cells = 0;
        };

        World(Journal &journal, const Config &config);

        // Builds the World from an admitted checkpoint state; rows keep its order.
        void import(const State &state);
        // Writes the persisted state; exact snapshots include transient holds.
        void export_state(State &state, bool exact) const;

        // Writers change only the cells whose value differs, so a command that
        // changes nothing leaves the journal untouched.
        void update_clock(const Clock &clock);
        void navigate(Identity space);
        // A navigation away from a Space that still exists makes it the previous Space.
        void settle_previous(Identity original);
        // Initializes a root Space instance and its initial Board. Identities are
        // issued in the contract order: the Space, then per spawn its Item and the
        // Item's revision. A refusal leaves partial writes for the command to abort.
        [[nodiscard]] std::expected<Identity, Failure> initialize_space(std::uint32_t definition, IdentityIssuer &issuer);

        [[nodiscard]] const Clock &clock() const noexcept {
            return clock_[0];
        }
        [[nodiscard]] const Places &places() const noexcept {
            return places_[0];
        }
        [[nodiscard]] std::uint32_t item_count() const noexcept {
            return items_order_[0].count;
        }
        [[nodiscard]] std::uint32_t space_count() const noexcept {
            return spaces_order_[0].count;
        }
        [[nodiscard]] std::uint32_t job_count() const noexcept {
            return jobs_order_[0].count;
        }
        // The active definition of a Space instance, or 0 when none is initialized.
        [[nodiscard]] Uid space_definition(Identity space) const noexcept;
        // The root Space instance created from a definition, or 0.
        [[nodiscard]] Identity root_space(Uid definition) const noexcept;

      private:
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
        // Board cells hold an Item row + 1; occupancy holds one bit per enabled-and-taken cell.
        Column<std::uint32_t> grid_;
        Column<std::uint64_t> occupancy_;

        template <class T> void update(Column<T> &column, std::uint32_t row, const T &value) {
            if (!(column[row] == value))
                journal_.set(column, row, value);
        }
        void append(Column<Links> &links, Column<Order> &order, std::uint32_t row);
        void reserve_spaces(std::uint32_t rows);
        void reserve_items(std::uint32_t rows);
        // Appends an Item row with its definition defaults; a cell outside the
        // 64×64 Board storage stays off the grid for admission to refuse.
        void birth(std::uint32_t definition, std::uint32_t space, std::uint8_t x, std::uint8_t y, Identity id,
                   Identity revision);
    };
} // namespace serakki::inline next
