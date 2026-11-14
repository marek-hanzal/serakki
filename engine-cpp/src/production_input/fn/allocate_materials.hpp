#pragma once

#include <cstddef>
#include <cstdint>
#include <memory_resource>
#include <span>
#include <vector>

namespace serakki {

struct MaterialSlot {
    std::span<const std::uint32_t> candidates;
    std::uint64_t quantity{};
};

struct MaterialAllocation {
    std::span<const std::uint32_t> item_ordinals;
};

// Returned allocations alias this scratch until the next invocation or destruction.
// Its resource must outlive these containers and cannot be reset while they retain storage.
class MaterialAllocationScratch {
  public:
    explicit MaterialAllocationScratch(std::pmr::memory_resource *resource);
    MaterialAllocationScratch(const MaterialAllocationScratch &) = delete;
    MaterialAllocationScratch &operator=(const MaterialAllocationScratch &) = delete;

  private:
    friend std::span<const MaterialAllocation> allocate_materials(std::span<const MaterialSlot>,
                                                                  MaterialAllocationScratch &);

    std::pmr::vector<std::uint32_t> identities_;
    std::pmr::vector<std::size_t> owners_;
    std::pmr::vector<std::size_t> counts_;
    std::pmr::vector<std::size_t> next_;
    std::pmr::vector<std::size_t> order_;
    std::pmr::vector<std::size_t> pending_;
    std::pmr::vector<std::uint32_t> visited_;
    std::pmr::vector<std::size_t> previous_slot_;
    std::pmr::vector<std::size_t> previous_identity_;
    std::pmr::vector<std::uint32_t> selected_;
    std::pmr::vector<std::size_t> offsets_;
    std::pmr::vector<MaterialAllocation> allocations_;
    std::uint32_t search_epoch_{};
};

// A pinned Item ordinal is spent at most once. Narrow-first ties and each result's
// occurrence order follow the supplied slots/candidates; demand never sizes allocation.
[[nodiscard]] std::span<const MaterialAllocation>
allocate_materials(std::span<const MaterialSlot> slots, MaterialAllocationScratch &scratch);

} // namespace serakki
