#pragma once

#include "runtime_memory/schema/storage_range.hpp"
#include "runtime_memory/service/paged_array.hpp"

#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <span>
#include <stdexcept>

namespace serakki {

// Versioned variable-length receipt storage. Free ranges belong to the same draft
// as their values; rollback cannot leak a reservation into the canonical parent.
// Mutations are for unpublished candidates. An allocation failure discards that
// candidate at its enclosing transaction boundary, not a partially applied plan.
template <typename T> class ReceiptStore {
  public:
    explicit ReceiptStore(const std::shared_ptr<RuntimeMemory> &memory)
        : values_(memory), free_(memory) {}

    [[nodiscard]] std::size_t size() const noexcept { return values_.size(); }
    [[nodiscard]] std::size_t live_size() const noexcept { return live_; }
    [[nodiscard]] const T &at(std::size_t index) const { return values_.at(index); }
    void set(std::size_t index, const T &value) { values_.set(index, value); }

    // Admission/hydration appends ordered receipts without consulting runtime holes.
    void push_back(const T &value) {
        if (size() == std::numeric_limits<std::uint32_t>::max()) {
            throw std::length_error("Runtime receipt capacity exhausted");
        }
        values_.push_back(value);
        ++live_;
    }

    [[nodiscard]] StorageRange allocate(std::span<const T> values) {
        if (values.empty()) {
            return {};
        }
        if (values.size() > std::numeric_limits<std::uint32_t>::max()) {
            throw std::length_error("Runtime receipt range exhausted");
        }
        const auto count = static_cast<std::uint32_t>(values.size());
        std::size_t selected = free_.size();
        for (std::size_t index = 0; index < free_.size(); ++index) {
            const auto range = free_.at(index);
            if (range.count >= count &&
                (selected == free_.size() || range.count < free_.at(selected).count)) {
                selected = index;
            }
        }
        if (selected == free_.size()) {
            if (values.size() > std::numeric_limits<std::uint32_t>::max() - size()) {
                throw std::length_error("Runtime receipt capacity exhausted");
            }
            const StorageRange allocated{static_cast<std::uint32_t>(size()), count};
            for (const auto &value : values) {
                push_back(value);
            }
            return allocated;
        }
        const auto available = free_.at(selected);
        const StorageRange allocated{available.begin, count};
        // Inputs belong to a prepared plan, never to mutable storage of this store.
        for (std::size_t index = 0; index < values.size(); ++index) {
            values_.set(static_cast<std::size_t>(allocated.begin) + index, values[index]);
        }
        if (available.count == count) {
            erase_free(selected);
        } else {
            free_.set(selected, {available.begin + count, available.count - count});
        }
        live_ += count;
        return allocated;
    }

    void release(StorageRange released) {
        if (released.count == 0) {
            return;
        }
        const auto begin = static_cast<std::size_t>(released.begin);
        const auto end = begin + released.count;
        if (end > size()) {
            throw std::out_of_range("Retired receipts exceed their owning version");
        }
        for (std::size_t index = 0; index < free_.size(); ++index) {
            const auto available = free_.at(index);
            const auto free_begin = static_cast<std::size_t>(available.begin);
            const auto free_end = free_begin + available.count;
            if (begin < free_end && free_begin < end) {
                throw std::logic_error("Runtime receipt range was retired twice");
            }
        }
        // Clear owned identity references immediately; predecessor pages stay pinned.
        for (std::size_t index = begin; index < end; ++index) {
            values_.set(index, T{});
        }
        live_ -= released.count;
        for (std::size_t index = 0; index < free_.size();) {
            const auto available = free_.at(index);
            const auto free_end = static_cast<std::size_t>(available.begin) + available.count;
            const auto released_end = static_cast<std::size_t>(released.begin) + released.count;
            if (free_end == released.begin || released_end == available.begin) {
                released.begin =
                    released.begin < available.begin ? released.begin : available.begin;
                released.count += available.count;
                erase_free(index);
                index = 0;
            } else {
                ++index;
            }
        }
        if (static_cast<std::size_t>(released.begin) + released.count == size()) {
            while (size() > released.begin) {
                values_.pop_back();
            }
        } else {
            free_.push_back(released);
        }
    }

  private:
    void erase_free(std::size_t index) {
        if (index + 1 != free_.size()) {
            free_.set(index, free_.at(free_.size() - 1));
        }
        free_.pop_back();
    }

    PagedArray<T> values_;
    PagedArray<StorageRange> free_;
    std::size_t live_ = 0;
};

} // namespace serakki
