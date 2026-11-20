// long-file: 257 lines; one owner: the World's journaled tables, their row types, closed writers and the reads every gameplay owner shares.
#pragma once

#include "config/service/config.hpp"
#include "identity/schema/identity.hpp"
#include "journal/service/journal.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"
#include "world/service/identity_index.hpp"

#include <cstddef>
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

        // The rows of one canonical order, first to last.
        class Rows {
          public:
            class iterator {
              public:
                using value_type = std::uint32_t;
                using difference_type = std::ptrdiff_t;

                [[nodiscard]] std::uint32_t operator*() const noexcept {
                    return row_;
                }
                iterator &operator++() noexcept {
                    row_ = (*links_)[row_].next;
                    return *this;
                }
                iterator operator++(int) noexcept {
                    auto copy = *this;
                    ++*this;
                    return copy;
                }
                friend bool operator==(const iterator &, const iterator &) = default;

              private:
                friend class Rows;
                iterator(const Column<Links> *links, std::uint32_t row) noexcept : links_(links), row_(row) {
                }
                const Column<Links> *links_ = nullptr;
                std::uint32_t row_ = no_row;
            };

            [[nodiscard]] iterator begin() const noexcept {
                return {links_, head_};
            }
            [[nodiscard]] iterator end() const noexcept {
                return {links_, no_row};
            }

          private:
            friend class World;
            Rows(const Column<Links> &links, std::uint32_t head) noexcept : links_(&links), head_(head) {
            }
            const Column<Links> *links_;
            std::uint32_t head_;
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
        [[nodiscard]] Rows items() const noexcept {
            return {item_links_, items_order_[0].head};
        }
        [[nodiscard]] Rows spaces() const noexcept {
            return {space_links_, spaces_order_[0].head};
        }
        [[nodiscard]] Rows jobs() const noexcept {
            return {job_links_, jobs_order_[0].head};
        }
        [[nodiscard]] Rows atmospheres() const noexcept {
            return {atmosphere_links_, atmospheres_order_[0].head};
        }
        [[nodiscard]] const ItemCore &item_core(std::uint32_t row) const noexcept {
            return item_core_[row];
        }
        [[nodiscard]] const ItemCell &item_cell(std::uint32_t row) const noexcept {
            return item_cell_[row];
        }
        [[nodiscard]] Identity item_revision(std::uint32_t row) const noexcept {
            return item_revision_[row];
        }
        [[nodiscard]] Identity item_hold(std::uint32_t row) const noexcept {
            return item_hold_[row];
        }
        // Counters and timers of an Item in UID order.
        [[nodiscard]] std::span<const CounterCell> item_counters(std::uint32_t row) const noexcept {
            return counters_.slice(item_counters_[row].first, item_counters_[row].count);
        }
        [[nodiscard]] std::span<const TimerCell> item_timers(std::uint32_t row) const noexcept {
            return timers_.slice(item_timers_[row].first, item_timers_[row].count);
        }
        [[nodiscard]] const SpaceRow &space(std::uint32_t row) const noexcept {
            return spaces_[row];
        }
        [[nodiscard]] const JobCore &job_core(std::uint32_t row) const noexcept {
            return job_core_[row];
        }
        [[nodiscard]] const JobClock &job_clock(std::uint32_t row) const noexcept {
            return job_clock_[row];
        }
        [[nodiscard]] const AtmosphereCell &atmosphere(std::uint32_t space) const noexcept {
            return atmospheres_[space];
        }
        // The row of a Space instance, or `no_row`.
        [[nodiscard]] std::uint32_t space_row(Identity space) const noexcept;
        // The active definition of a Space instance, or 0 when none is initialized.
        [[nodiscard]] Uid space_definition(Identity space) const noexcept;
        // The root Space instance created from a definition, or 0.
        [[nodiscard]] Identity root_space(Uid definition) const noexcept;

      private:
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
