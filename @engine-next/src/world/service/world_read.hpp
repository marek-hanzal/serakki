// long-file: 262 lines; one owner: every gameplay read of the World, each a journaled cell read live or as of a snapshot.
#pragma once

#include "identity/schema/location.hpp"
#include "world/service/world.hpp"

#include <cstddef>
#include <optional>
#include <vector>

namespace serakki::inline next {
    // Every gameplay read of the World: live, as of an open savepoint mark, or as
    // the running command found it. Planning reads the World as its plan began
    // while effects already write it, and a command's presentation compares the
    // World it found with the one it commits, so readers never touch columns
    // directly. A read is a value: as-of cells exist only in the journal.
    class WorldRead {
      public:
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
                    row_ = (snapshot_ ? snapshot_->read(*links_, row_) : (*links_)[row_]).next;
                    return *this;
                }
                iterator operator++(int) noexcept {
                    auto copy = *this;
                    ++*this;
                    return copy;
                }
                friend bool operator==(const iterator &left, const iterator &right) noexcept {
                    return left.row_ == right.row_;
                }

              private:
                friend class Rows;
                iterator(const Snapshot *snapshot, const Column<World::Links> *links, std::uint32_t row) noexcept
                    : snapshot_(snapshot), links_(links), row_(row) {
                }
                const Snapshot *snapshot_ = nullptr;
                const Column<World::Links> *links_ = nullptr;
                std::uint32_t row_ = no_row;
            };

            [[nodiscard]] iterator begin() const noexcept {
                return {snapshot_, links_, head_};
            }
            [[nodiscard]] iterator end() const noexcept {
                return {snapshot_, links_, no_row};
            }

          private:
            friend class WorldRead;
            Rows(const Snapshot *snapshot, const Column<World::Links> &links, std::uint32_t head) noexcept
                : snapshot_(snapshot), links_(&links), head_(head) {
            }
            const Snapshot *snapshot_;
            const Column<World::Links> *links_;
            std::uint32_t head_;
        };

        WorldRead(const World &world, const Snapshot *snapshot) noexcept : world_(&world), snapshot_(snapshot) {
        }

        [[nodiscard]] const Config &config() const noexcept {
            return world_->config_;
        }
        [[nodiscard]] World::Clock clock() const noexcept {
            return get(world_->clock_, 0);
        }
        [[nodiscard]] World::Places places() const noexcept {
            return get(world_->places_, 0);
        }
        // The timeline instant an Item's timers count down from: a step's start
        // until the Item's turn in that step has passed, else the timeline.
        [[nodiscard]] std::uint64_t timer_now(Identity item) const noexcept {
            const auto &step = world_->step_;
            const auto timeline = clock().timeline;
            const bool pending = step.phase == World::Step::Phase::jobs ||
                                 (step.phase == World::Step::Phase::intervals && item > step.frontier);
            return pending && item <= step.cutoff ? timeline - 100 : timeline;
        }
        [[nodiscard]] std::uint32_t item_count() const noexcept {
            return get(world_->items_order_, 0).count;
        }
        [[nodiscard]] std::uint32_t space_count() const noexcept {
            return get(world_->spaces_order_, 0).count;
        }
        [[nodiscard]] std::uint32_t job_count() const noexcept {
            return get(world_->jobs_order_, 0).count;
        }
        [[nodiscard]] Rows items() const noexcept {
            return {snapshot_, world_->item_links_, get(world_->items_order_, 0).head};
        }
        [[nodiscard]] Rows spaces() const noexcept {
            return {snapshot_, world_->space_links_, get(world_->spaces_order_, 0).head};
        }
        [[nodiscard]] Rows jobs() const noexcept {
            return {snapshot_, world_->job_links_, get(world_->jobs_order_, 0).head};
        }
        [[nodiscard]] Rows atmospheres() const noexcept {
            return {snapshot_, world_->atmosphere_links_, get(world_->atmospheres_order_, 0).head};
        }
        [[nodiscard]] World::ItemCore item_core(std::uint32_t row) const noexcept {
            return get(world_->item_core_, row);
        }
        [[nodiscard]] World::ItemCell item_cell(std::uint32_t row) const noexcept {
            return get(world_->item_cell_, row);
        }
        [[nodiscard]] Identity item_revision(std::uint32_t row) const noexcept {
            return get(world_->item_revision_, row);
        }
        [[nodiscard]] Identity item_hold(std::uint32_t row) const noexcept {
            return get(world_->item_hold_, row);
        }
        // The Job an Item owns, or 0.
        [[nodiscard]] Identity item_job(std::uint32_t row) const noexcept {
            return get(world_->item_job_, row);
        }
        // Board order: Items of one Board ascend by order key.
        [[nodiscard]] std::uint64_t item_order_key(std::uint32_t row) const noexcept {
            return get(world_->item_order_key_, row);
        }
        // The members of one Board in Board order.
        [[nodiscard]] Rows members(std::uint32_t space) const noexcept {
            return {snapshot_, world_->board_links_, get(world_->board_order_, space).head};
        }
        // The Space instances an Item owns, in creation order.
        [[nodiscard]] Rows owned_spaces(std::uint32_t item) const noexcept {
            return {snapshot_, world_->owned_links_, get(world_->owned_spaces_, item).head};
        }
        // An Item's Counters and timers in UID order.
        [[nodiscard]] std::uint32_t counter_count(std::uint32_t item) const noexcept {
            return get(world_->item_counters_, item).count;
        }
        [[nodiscard]] World::CounterCell counter_at(std::uint32_t item, std::uint32_t index) const noexcept {
            return get(world_->counters_, get(world_->item_counters_, item).first + index);
        }
        [[nodiscard]] std::uint32_t timer_count(std::uint32_t item) const noexcept {
            return get(world_->item_timers_, item).count;
        }
        [[nodiscard]] World::TimerCell timer_at(std::uint32_t item, std::uint32_t index) const noexcept {
            return get(world_->timers_, get(world_->item_timers_, item).first + index);
        }
        // An Item's Counter by UID.
        [[nodiscard]] std::optional<World::CounterCell> counter(std::uint32_t item, Uid uid) const noexcept;
        [[nodiscard]] World::SpaceRow space(std::uint32_t row) const noexcept {
            return get(world_->spaces_, row);
        }
        [[nodiscard]] World::JobCore job_core(std::uint32_t row) const noexcept {
            return get(world_->job_core_, row);
        }
        [[nodiscard]] World::JobClock job_clock(std::uint32_t row) const noexcept {
            return get(world_->job_clock_, row);
        }
        // A Job's remaining ms: a runWhile Job counts its own remaining time down,
        // any other keeps a deadline on the timeline.
        [[nodiscard]] std::uint64_t job_remaining(std::uint32_t row) const noexcept;
        // The Board cell of a live Item.
        [[nodiscard]] Location location(std::uint32_t item) const noexcept {
            const auto cell = item_cell(item);
            return {space(item_core(item).space).id, {cell.x, cell.y}};
        }
        // A Space row's atmosphere override; an absent override names atmosphere 0.
        [[nodiscard]] World::AtmosphereCell atmosphere(std::uint32_t space) const noexcept {
            return get(world_->atmospheres_, space);
        }
        // The row of a live Item, Space instance or Job, or `no_row`.
        [[nodiscard]] std::uint32_t item_row(Identity item) const noexcept {
            return row(item, IdentityRole::item);
        }
        [[nodiscard]] std::uint32_t space_row(Identity space) const noexcept {
            return row(space, IdentityRole::space);
        }
        [[nodiscard]] std::uint32_t job_row(Identity job) const noexcept {
            return row(job, IdentityRole::job);
        }
        // The Item row on a Board cell inside the 64×64 storage, or `no_row`; on a
        // stacked cell of an unsettled Board, the last member in Board order.
        [[nodiscard]] std::uint32_t occupant(std::uint32_t space, std::uint32_t x, std::uint32_t y) const noexcept {
            if (get(world_->unsettled_, space) != 0) [[unlikely]]
                return scanned_occupant(space, x, y);
            const auto cell = get(world_->grid_, (space * 64 + y) * 64 + x);
            return cell == 0 ? no_row : cell - 1;
        }
        // The occupied cells of one Board line, one bit per x.
        [[nodiscard]] std::uint64_t occupied_line(std::uint32_t space, std::uint32_t y) const noexcept {
            if (get(world_->unsettled_, space) != 0) [[unlikely]]
                return scanned_line(space, y);
            return get(world_->occupancy_, space * 64 + y);
        }
        // Live Items of one definition or one declared Group, in every Space.
        [[nodiscard]] std::uint32_t definition_population(std::uint32_t definition) const noexcept {
            return get(world_->definition_population_, definition);
        }
        [[nodiscard]] std::uint32_t group_population(std::uint32_t group) const noexcept {
            return get(world_->group_population_, group);
        }
        // Members of one Board: all of them, of one definition or of one declared Group.
        [[nodiscard]] std::uint32_t member_count(std::uint32_t space) const noexcept {
            return get(world_->board_order_, space).count;
        }
        [[nodiscard]] std::uint32_t member_population(std::uint32_t space, std::uint32_t definition) const noexcept {
            return get(world_->space_definition_population_,
                       space * static_cast<std::uint32_t>(config().items().size()) + definition);
        }
        [[nodiscard]] std::uint32_t member_group_population(std::uint32_t space, std::uint32_t group) const noexcept {
            return get(world_->space_group_population_, space * config().group_count() + group);
        }
        // A settled Board's occupied cells of one definition, and of held Items, on one line.
        [[nodiscard]] std::uint64_t definition_line(std::uint32_t space, std::uint32_t definition,
                                                    std::uint32_t y) const noexcept {
            return get(world_->definition_lines_,
                       (space * static_cast<std::uint32_t>(config().items().size()) + definition) * 64 + y);
        }
        [[nodiscard]] std::uint64_t held_line(std::uint32_t space, std::uint32_t y) const noexcept {
            return get(world_->held_lines_, space * 64 + y);
        }
        // Whether a Board's grid holds each member in its own cell: false only for an
        // initial Board before world admission.
        [[nodiscard]] bool settled(std::uint32_t space) const noexcept {
            return get(world_->unsettled_, space) == 0;
        }
        // The active definition of a Space instance, or 0 when none is initialized.
        [[nodiscard]] Uid space_definition(Identity space) const noexcept;
        // The root Space instance created from a definition, or 0.
        [[nodiscard]] Identity root_space(Uid definition) const noexcept;
        // The Item rows on one Board in Board order.
        void board(std::uint32_t space, std::vector<std::uint32_t> &rows) const;

      private:
        const World *world_;
        const Snapshot *snapshot_;

        [[nodiscard]] std::uint32_t scanned_occupant(std::uint32_t space, std::uint32_t x, std::uint32_t y) const noexcept;
        [[nodiscard]] std::uint64_t scanned_line(std::uint32_t space, std::uint32_t y) const noexcept;

        template <class T> [[nodiscard]] T get(const Column<T> &column, std::uint32_t row) const noexcept {
            return !snapshot_ || snapshot_->current() ? column[row] : snapshot_->read(column, row);
        }
        [[nodiscard]] std::uint32_t row(Identity id, IdentityRole role) const noexcept {
            const auto entry = world_->index_.find(id, snapshot_);
            return entry.role == role ? entry.row : no_row;
        }
    };

    inline WorldRead World::read() const noexcept {
        return {*this, nullptr};
    }

    inline WorldRead World::read(const Snapshot &snapshot) const noexcept {
        return {*this, &snapshot};
    }
} // namespace serakki::inline next
