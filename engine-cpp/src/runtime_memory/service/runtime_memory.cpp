#include "runtime_memory/service/runtime_memory.hpp"

#include <algorithm>
#include <limits>
#include <stdexcept>

namespace serakki {
namespace {
std::pmr::memory_resource *checked_upstream(std::pmr::memory_resource *upstream) {
    if (upstream == nullptr) {
        throw std::invalid_argument("Memory accounting requires an upstream resource");
    }
    return upstream;
}
void allocated(MemoryCounters &counters, std::size_t bytes) noexcept {
    ++counters.allocations;
    counters.live_bytes += bytes;
    counters.allocated_bytes += bytes;
    counters.peak_bytes = std::max(counters.peak_bytes, counters.live_bytes);
}

void deallocated(MemoryCounters &counters, std::size_t bytes) noexcept {
    ++counters.deallocations;
    counters.live_bytes -= bytes;
}
} // namespace

CountingMemoryResource::CountingMemoryResource(std::pmr::memory_resource *upstream)
    : upstream_(checked_upstream(upstream)) {}

const MemoryCounters &CountingMemoryResource::counters() const noexcept { return counters_; }

void *CountingMemoryResource::do_allocate(std::size_t bytes, std::size_t alignment) {
    void *result = upstream_->allocate(bytes, alignment);
    allocated(counters_, bytes);
    return result;
}

void CountingMemoryResource::do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) {
    upstream_->deallocate(memory, bytes, alignment);
    deallocated(counters_, bytes);
}

bool CountingMemoryResource::do_is_equal(const std::pmr::memory_resource &other) const noexcept {
    return this == &other;
}

RuntimeMemory::RuntimeMemory(std::pmr::memory_resource *upstream)
    : upstream_(upstream), pool_(std::pmr::pool_options{256, 65536}, &upstream_) {}

const MemoryCounters &RuntimeMemory::requests() const noexcept { return requests_; }
const MemoryCounters &RuntimeMemory::upstream() const noexcept { return upstream_.counters(); }

std::uint64_t RuntimeMemory::issue_value_identity() {
    if (next_value_identity_ == std::numeric_limits<std::uint64_t>::max()) {
        throw std::length_error("Runtime receipt identity storage exhausted");
    }
    return next_value_identity_++;
}

void *RuntimeMemory::do_allocate(std::size_t bytes, std::size_t alignment) {
    void *result = pool_.allocate(bytes, alignment);
    allocated(requests_, bytes);
    return result;
}

void RuntimeMemory::do_deallocate(void *memory, std::size_t bytes, std::size_t alignment) {
    pool_.deallocate(memory, bytes, alignment);
    deallocated(requests_, bytes);
}

bool RuntimeMemory::do_is_equal(const std::pmr::memory_resource &other) const noexcept {
    return this == &other;
}
} // namespace serakki
