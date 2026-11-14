#include "production_input/fn/allocate_materials.hpp"

#include <algorithm>
#include <limits>
#include <numeric>

namespace serakki {

MaterialAllocationScratch::MaterialAllocationScratch(std::pmr::memory_resource *resource)
    : identities_(resource), owners_(resource), counts_(resource), next_(resource),
      order_(resource), pending_(resource), visited_(resource), previous_slot_(resource),
      previous_identity_(resource), selected_(resource), offsets_(resource),
      allocations_(resource) {}

std::span<const MaterialAllocation> allocate_materials(std::span<const MaterialSlot> slots,
                                                       MaterialAllocationScratch &scratch) {
    constexpr auto no_owner = std::numeric_limits<std::size_t>::max();
    auto &identities = scratch.identities_;
    identities.clear();
    for (const auto &slot : slots)
        identities.insert(identities.end(), slot.candidates.begin(), slot.candidates.end());
    std::ranges::sort(identities);
    identities.erase(std::unique(identities.begin(), identities.end()), identities.end());
    auto identity_index = [&identities](std::uint32_t id) {
        return static_cast<std::size_t>(std::lower_bound(identities.begin(), identities.end(), id) -
                                        identities.begin());
    };

    scratch.owners_.assign(identities.size(), no_owner);
    scratch.counts_.assign(slots.size(), 0);
    scratch.next_.assign(slots.size(), 0);
    scratch.order_.resize(slots.size());
    std::iota(scratch.order_.begin(), scratch.order_.end(), std::size_t{0});
    std::ranges::sort(scratch.order_, [&slots](std::size_t first, std::size_t second) {
        const auto first_count = slots[first].candidates.size();
        const auto second_count = slots[second].candidates.size();
        return first_count < second_count || (first_count == second_count && first < second);
    });
    scratch.visited_.resize(slots.size());
    scratch.previous_slot_.resize(slots.size());
    scratch.previous_identity_.resize(slots.size());

    for (auto start : scratch.order_) {
        while (static_cast<std::uint64_t>(scratch.counts_[start]) < slots[start].quantity) {
            bool found = false;
            while (scratch.next_[start] < slots[start].candidates.size()) {
                const auto id = identity_index(slots[start].candidates[scratch.next_[start]++]);
                if (scratch.owners_[id] != no_owner)
                    continue;
                scratch.owners_[id] = start;
                ++scratch.counts_[start];
                found = true;
                break;
            }
            if (found)
                continue;
            if (scratch.search_epoch_ == std::numeric_limits<std::uint32_t>::max()) {
                std::ranges::fill(scratch.visited_, 0);
                scratch.search_epoch_ = 0;
            }
            ++scratch.search_epoch_;
            scratch.pending_.clear();
            scratch.pending_.push_back(start);
            scratch.visited_[start] = scratch.search_epoch_;
            scratch.previous_slot_[start] = no_owner;
            std::size_t cursor = 0;
            while (cursor < scratch.pending_.size() && !found) {
                const auto slot = scratch.pending_[cursor++];
                for (auto ordinal : slots[slot].candidates) {
                    const auto id = identity_index(ordinal);
                    const auto owner = scratch.owners_[id];
                    if (owner == no_owner) {
                        auto destination = slot;
                        auto available = id;
                        for (;;) {
                            scratch.owners_[available] = destination;
                            ++scratch.counts_[destination];
                            const auto previous = scratch.previous_slot_[destination];
                            if (previous == no_owner)
                                break;
                            --scratch.counts_[destination];
                            available = scratch.previous_identity_[destination];
                            destination = previous;
                        }
                        found = true;
                        break;
                    }
                    if (scratch.visited_[owner] != scratch.search_epoch_) {
                        scratch.visited_[owner] = scratch.search_epoch_;
                        scratch.previous_slot_[owner] = slot;
                        scratch.previous_identity_[owner] = id;
                        scratch.pending_.push_back(owner);
                    }
                }
            }
            if (!found)
                break;
        }
    }

    scratch.selected_.clear();
    scratch.offsets_.clear();
    for (std::size_t slot = 0; slot < slots.size(); ++slot) {
        scratch.offsets_.push_back(scratch.selected_.size());
        for (auto ordinal : slots[slot].candidates)
            if (scratch.owners_[identity_index(ordinal)] == slot)
                scratch.selected_.push_back(ordinal);
    }
    scratch.allocations_.clear();
    for (std::size_t slot = 0; slot < slots.size(); ++slot) {
        const auto begin = scratch.offsets_[slot];
        const auto end =
            slot + 1 < slots.size() ? scratch.offsets_[slot + 1] : scratch.selected_.size();
        scratch.allocations_.push_back(
            {std::span<const std::uint32_t>{scratch.selected_}.subspan(begin, end - begin)});
    }
    return scratch.allocations_;
}

} // namespace serakki
