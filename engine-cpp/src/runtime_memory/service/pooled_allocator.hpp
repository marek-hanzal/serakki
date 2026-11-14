#pragma once

#include "runtime_memory/service/runtime_memory.hpp"

#include <limits>
#include <memory>
#include <new>
#include <stdexcept>
#include <utility>

namespace serakki {

// Escaping shared control blocks must own the resource through their own final
// deallocation, after the payload destructor released its containers and leases.
// This allocator is for those sparse control-plane receipts, never Item slots.
template <typename T> class PooledAllocator {
  public:
    using value_type = T;
    explicit PooledAllocator(std::shared_ptr<RuntimeMemory> memory) : memory_(std::move(memory)) {
        if (!memory_)
            throw std::invalid_argument("Pooled allocator requires a memory owner");
    }
    template <typename U>
    PooledAllocator(const PooledAllocator<U> &other) noexcept : memory_(other.memory_) {}
    [[nodiscard]] T *allocate(std::size_t count) {
        if (count > std::numeric_limits<std::size_t>::max() / sizeof(T))
            throw std::bad_array_new_length();
        return static_cast<T *>(memory_->allocate(count * sizeof(T), alignof(T)));
    }
    void deallocate(T *storage, std::size_t count) noexcept {
        memory_->deallocate(storage, count * sizeof(T), alignof(T));
    }
    template <typename U> bool operator==(const PooledAllocator<U> &other) const noexcept {
        return memory_ == other.memory_;
    }

  private:
    template <typename U> friend class PooledAllocator;
    std::shared_ptr<RuntimeMemory> memory_;
};

} // namespace serakki
