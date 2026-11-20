// long-file: 254 lines; one owner: the undo log, whose columns, two record tiers and snapshots share one record layout and its dirty bits.
#pragma once

#include "invariant/fn/fatal.hpp"

#include <algorithm>
#include <bit>
#include <boost/unordered/unordered_flat_map.hpp>
#include <cstdint>
#include <cstring>
#include <memory>
#include <span>
#include <type_traits>
#include <vector>

// The undo log of the World. Every persistent byte changes through Journal::set
// on a registered Column, so a rejected command or a rejected nested attempt
// restores exactly its earlier bytes without copying pages or scanning tables.
//
// Two tiers:
// - the command tier records each cell once per command (a dirty bit marks it),
//   so a long command never grows the log beyond the cells it touched;
// - the operation tier, active while any savepoint is open, records every write
//   after the savepoint's mark, so nested attempts roll back to their mark.
// Capacity growth is never undone; logical sizes are cells like any other.
namespace serakki::inline next {
    class Journal;
    class Snapshot;

    // A type-erased view of one column's storage, owned by its Column.
    struct ColumnStorage {
        std::byte *rows = nullptr;
        std::uint64_t *dirty = nullptr;
        std::uint32_t capacity = 0;
        std::uint16_t row_size = 0;
    };

    // A dense table of trivially copyable rows of at most 24 bytes.
    template <class T> class Column {
        static_assert(std::is_trivially_copyable_v<T> && sizeof(T) <= 24, "Journaled cells are small plain values.");

      public:
        explicit Column(Journal &journal);
        Column(const Column &) = delete;
        Column &operator=(const Column &) = delete;

        [[nodiscard]] const T &operator[](std::uint32_t row) const noexcept {
            SK_ASSUME(row < storage_.capacity);
            return reinterpret_cast<const T *>(storage_.rows)[row];
        }

        [[nodiscard]] std::uint32_t capacity() const noexcept {
            return storage_.capacity;
        }

        // `count` consecutive rows from `first`.
        [[nodiscard]] std::span<const T> slice(std::uint32_t first, std::uint32_t count) const noexcept {
            SK_ASSERT(std::uint64_t{first} + count <= storage_.capacity);
            return {reinterpret_cast<const T *>(storage_.rows) + first, count};
        }

        // Grows to at least `rows` zero-initialized rows; growth survives rollback.
        // More rows than a u32 row index addresses exhaust the process.
        void reserve(std::uint64_t rows);

      private:
        friend class Journal;
        friend class Snapshot;
        ColumnStorage storage_;
        std::unique_ptr<std::byte[]> data_;
        std::unique_ptr<std::uint64_t[]> dirty_;
        Journal &journal_;
        std::uint16_t id_;
    };

    class Journal {
      public:
        // A savepoint: the operation-tier length and the net write count when it opened.
        struct Mark {
            std::uint32_t position = 0;
            std::uint64_t writes = 0;
        };

        Journal() = default;
        Journal(const Journal &) = delete;
        Journal &operator=(const Journal &) = delete;

        template <class T> void set(Column<T> &column, std::uint32_t row, const T &value) {
            SK_ASSUME(row < column.storage_.capacity);
            auto *cell = column.storage_.rows + std::size_t{row} * sizeof(T);
            auto &word = column.storage_.dirty[row >> 6];
            const auto bit = std::uint64_t{1} << (row & 63);
            if (!(word & bit)) [[unlikely]] {
                word |= bit;
                command_.push_back(record(column.id_, row, cell, sizeof(T)));
            }
            if (open_ != 0)
                operation_.push_back(record(column.id_, row, cell, sizeof(T)));
            std::memcpy(cell, &value, sizeof(T));
            ++writes_;
        }

        // Opens a nested savepoint; marks close in reverse order of opening.
        [[nodiscard]] Mark open() noexcept {
            ++open_;
            return {static_cast<std::uint32_t>(operation_.size()), writes_};
        }

        // Keeps the writes since `mark`; they stay undoable by any enclosing savepoint.
        void close(Mark mark) noexcept;
        // Restores every cell written since `mark` and closes it.
        void rollback(Mark mark) noexcept;
        // Ends a command: its writes become the committed world.
        void commit() noexcept;
        // Ends a command by restoring the world it started from.
        void abort() noexcept;

        // Whether the open command kept any write: writes a savepoint rolled back do not count.
        [[nodiscard]] bool touched() const noexcept {
            return writes_ != 0;
        }

        [[nodiscard]] bool idle() const noexcept {
            return command_.empty() && operation_.empty() && open_ == 0;
        }

      private:
        template <class T> friend class Column;
        friend class Snapshot;

        struct Record {
            std::uint16_t column;
            std::uint8_t size;
            std::uint32_t row;
            alignas(8) std::byte old[24];
        };

        static Record record(std::uint16_t column, std::uint32_t row, const std::byte *cell, std::size_t size) noexcept {
            Record result{column, static_cast<std::uint8_t>(size), row, {}};
            std::memcpy(result.old, cell, size);
            return result;
        }

        void restore(const Record &entry) noexcept;
        std::uint16_t attach(ColumnStorage &storage);

        std::vector<ColumnStorage *> columns_;
        std::vector<Record> command_, operation_;
        std::uint32_t open_ = 0;
        std::uint64_t writes_ = 0;
        // Counts rollbacks, which rewrite the operation tier under its readers, and
        // settled commands, which end the command tier its snapshots read.
        std::uint32_t rollbacks_ = 0, settled_ = 0;
    };

    // The journaled columns as of an open savepoint mark, or as the running
    // command found them: a cell written since then reads the old value its first
    // later record saved. The overlay folds new records lazily; a savepoint
    // snapshot starts over when a rollback rewrote the operation tier, while the
    // command tier only grows until the command ends. A savepoint snapshot is read
    // only while its mark stays open, a command snapshot only until the command ends.
    class Snapshot {
      public:
        Snapshot(const Journal &journal, Journal::Mark mark) noexcept
            : journal_(journal), records_(&journal.operation_), mark_(mark.position), scanned_(mark.position),
              epoch_(journal.rollbacks_) {
        }
        // The World as the running command found it.
        explicit Snapshot(const Journal &journal) noexcept
            : journal_(journal), records_(&journal.command_), epoch_(journal.settled_) {
        }

        // Nothing recorded since the mark: the columns still hold the snapshot.
        [[nodiscard]] bool current() const noexcept {
            SK_ASSERT(operation() ? journal_.open_ != 0 && mark_ <= journal_.operation_.size()
                                  : epoch_ == journal_.settled_);
            return records_->size() == mark_;
        }

        template <class T> [[nodiscard]] T read(const Column<T> &column, std::uint32_t row) const {
            if (current()) [[likely]]
                return column[row];
            return overlaid(column, row);
        }

      private:
        template <class T> [[gnu::noinline]] T overlaid(const Column<T> &column, std::uint32_t row) const {
            fold();
            if (const auto found = overlay_.find(key(column.id_, row)); found != overlay_.end()) {
                T value;
                std::memcpy(&value, (*records_)[found->second].old, sizeof(T));
                return value;
            }
            return column[row];
        }

        static std::uint64_t key(std::uint16_t column, std::uint32_t row) noexcept {
            return std::uint64_t{column} << 32 | row;
        }

        [[nodiscard]] bool operation() const noexcept {
            return records_ == &journal_.operation_;
        }

        void fold() const;

        const Journal &journal_;
        const std::vector<Journal::Record> *records_;
        std::uint32_t mark_ = 0;
        mutable std::uint32_t scanned_ = 0, epoch_ = 0;
        mutable boost::unordered_flat_map<std::uint64_t, std::uint32_t> overlay_;
    };

    template <class T>
    Column<T>::Column(Journal &journal) : journal_(journal), id_(journal.attach(storage_)) {
        storage_.row_size = sizeof(T);
    }

    // Column growth in 64-bit arithmetic: capacity doubles from 64 rows up to the
    // u32 row index, and a dirty bitmap holds one bit per row.
    namespace journal_detail {
        inline constexpr std::uint64_t row_limit = ~std::uint32_t{0};

        constexpr std::uint32_t grown_capacity(std::uint32_t current, std::uint64_t rows) noexcept {
            return static_cast<std::uint32_t>(std::min(std::max({rows, std::uint64_t{current} * 2, std::uint64_t{64}}), row_limit));
        }

        constexpr std::size_t dirty_words(std::uint32_t capacity) noexcept {
            return (std::size_t{capacity} + 63) / 64;
        }

        static_assert(grown_capacity(std::uint32_t{1} << 31, (std::uint64_t{1} << 31) + 1) == row_limit);
        static_assert(dirty_words(~std::uint32_t{0}) == std::size_t{1} << 26);
    } // namespace journal_detail

    template <class T> void Column<T>::reserve(std::uint64_t rows) {
        if (rows <= storage_.capacity)
            return;
        if (rows > journal_detail::row_limit)
            fatal("A journaled column exceeded its row index.");
        const auto capacity = journal_detail::grown_capacity(storage_.capacity, rows);
        auto data = std::make_unique<std::byte[]>(std::size_t{capacity} * sizeof(T));
        auto dirty = std::make_unique<std::uint64_t[]>(journal_detail::dirty_words(capacity));
        if (storage_.capacity != 0) {
            std::memcpy(data.get(), data_.get(), std::size_t{storage_.capacity} * sizeof(T));
            std::memcpy(dirty.get(), dirty_.get(), journal_detail::dirty_words(storage_.capacity) * sizeof(std::uint64_t));
        }
        data_ = std::move(data);
        dirty_ = std::move(dirty);
        storage_.rows = data_.get();
        storage_.dirty = dirty_.get();
        storage_.capacity = capacity;
    }
} // namespace serakki::inline next
