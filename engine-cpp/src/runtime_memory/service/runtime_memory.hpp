#pragma once

#include <cstddef>
#include <cstdint>
#include <memory_resource>

namespace serakki {

struct MemoryCounters {
    std::size_t allocations = 0;
    std::size_t deallocations = 0;
    std::size_t live_bytes = 0;
    std::size_t peak_bytes = 0;
    std::size_t allocated_bytes = 0;
};

// Counts allocator requests, not operating-system page commitments or resident memory.
class CountingMemoryResource final : public std::pmr::memory_resource {
  public:
    explicit CountingMemoryResource(
        std::pmr::memory_resource *upstream = std::pmr::new_delete_resource());
    [[nodiscard]] const MemoryCounters &counters() const noexcept;

  private:
    void *do_allocate(std::size_t bytes, std::size_t alignment) override;
    void do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) override;
    bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override;

    std::pmr::memory_resource *upstream_;
    MemoryCounters counters_;
};

// One session's single-threaded reusable storage. No release/reset operation is exposed:
// snapshots and scratch containers may retain allocated blocks until their own retirement.
class RuntimeMemory final : public std::pmr::memory_resource {
  public:
    explicit RuntimeMemory(std::pmr::memory_resource *upstream = std::pmr::new_delete_resource());
    [[nodiscard]] const MemoryCounters &requests() const noexcept;
    [[nodiscard]] const MemoryCounters &upstream() const noexcept;
    // Logical immutable receipt values need identity even when their pooled
    // storage is recycled. Issuance is allocation-free and never rolls back.
    [[nodiscard]] std::uint64_t issue_value_identity();

  private:
    void *do_allocate(std::size_t bytes, std::size_t alignment) override;
    void do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) override;
    bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override;

    CountingMemoryResource upstream_;
    std::pmr::unsynchronized_pool_resource pool_;
    MemoryCounters requests_;
    std::uint64_t next_value_identity_ = 1;
};

} // namespace serakki
