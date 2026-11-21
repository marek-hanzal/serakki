// long-file: 296 lines; cohesive O(1) 100ms-step timing wheel with 512-bit non-empty ring mask and zero-alloc horizon rebucketing.
#pragma once

#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <vector>

namespace neon {

// O(1) insert/erase/rekey 100ms-step timing wheel for jobs and interval owners.
// Buckets hold slots whose due_step falls within [horizon_, horizon_ + kWheelSize).
// Overdue entries (due_step < horizon_) live in bucket kOverdueBucket.
// Far-future entries (due_step >= horizon_ + kWheelSize) live in bucket kFarBucket
// and are promoted only when target_step reaches min_far_step_.
class TimingWheel {
  public:
    static constexpr std::uint32_t kWheelBits = 9;
    static constexpr std::uint32_t kWheelSize = 1U << kWheelBits; // 512 steps = 51.2s
    static constexpr std::uint32_t kWheelMask = kWheelSize - 1;
    static constexpr std::uint16_t kOverdueBucket = static_cast<std::uint16_t>(kWheelSize);
    static constexpr std::uint16_t kFarBucket = static_cast<std::uint16_t>(kWheelSize + 1);
    static constexpr std::uint16_t kAbsentBucket = 0xFFFFU;

    struct Locator {
        std::uint64_t deadline_ms = 0;
        std::uint32_t index_in_bucket = 0;
        std::uint16_t bucket = kAbsentBucket;
    };

    TimingWheel() : buckets_(kWheelSize + 2) {}

    void clear() noexcept {
        for (auto &b : buckets_) b.clear();
        loc_.clear();
        nonempty_mask_.fill(0);
        rebucket_scratch_.clear();
        active_count_ = 0;
        horizon_ = 0;
        min_far_step_ = std::numeric_limits<std::uint64_t>::max();
    }

    void ensure_slot(serakki::slot::Slot slot) {
        if (slot >= loc_.size()) loc_.resize(static_cast<std::size_t>(slot) + 1);
    }

    [[nodiscard]] std::uint64_t horizon() const noexcept { return horizon_; }
    [[nodiscard]] std::uint32_t size() const noexcept { return active_count_; }
    [[nodiscard]] bool empty() const noexcept { return active_count_ == 0; }

    [[nodiscard]] bool contains(serakki::slot::Slot slot) const noexcept {
        return slot < loc_.size() && loc_[slot].bucket != kAbsentBucket;
    }

    [[nodiscard]] std::uint64_t deadline(serakki::slot::Slot slot) const noexcept {
        return loc_[slot].deadline_ms;
    }

    [[nodiscard]] static std::uint64_t step_of(std::uint64_t deadline_ms) noexcept {
        return deadline_ms == 0 ? 0 : (deadline_ms + (kStepMs - 1)) / kStepMs;
    }

    void insert(serakki::slot::Slot slot, std::uint64_t deadline_ms) {
        ensure_slot(slot);
        auto &loc = loc_[slot];
        if (loc.bucket != kAbsentBucket) {
            rekey(slot, deadline_ms);
            return;
        }
        loc.deadline_ms = deadline_ms;
        const std::uint16_t b = bucket_for(deadline_ms);
        place_in_bucket(slot, b);
        ++active_count_;
    }

    void erase(serakki::slot::Slot slot) noexcept {
        if (slot >= loc_.size()) return;
        auto &loc = loc_[slot];
        const std::uint16_t b = loc.bucket;
        if (b == kAbsentBucket) return;
        remove_from_bucket(slot, b);
        loc.bucket = kAbsentBucket;
        loc.index_in_bucket = 0;
        --active_count_;
    }

    void rekey(serakki::slot::Slot slot, std::uint64_t new_deadline_ms) {
        ensure_slot(slot);
        auto &loc = loc_[slot];
        if (loc.bucket == kAbsentBucket) {
            insert(slot, new_deadline_ms);
            return;
        }
        const std::uint16_t new_b = bucket_for(new_deadline_ms);
        loc.deadline_ms = new_deadline_ms;
        if (new_b == loc.bucket) {
            if (new_b == kFarBucket) {
                const std::uint64_t s = step_of(new_deadline_ms);
                if (s < min_far_step_) min_far_step_ = s;
            }
            return;
        }
        remove_from_bucket(slot, loc.bucket);
        place_in_bucket(slot, new_b);
    }

    // Updates deadline in place right before a bulk reset_horizon() call, avoiding intermediate bucket moves.
    void set_deadline_deferred(serakki::slot::Slot slot, std::uint64_t new_deadline_ms) {
        if (slot >= loc_.size() || loc_[slot].bucket == kAbsentBucket) {
            insert(slot, new_deadline_ms);
            return;
        }
        loc_[slot].deadline_ms = new_deadline_ms;
    }

    // Collects all slots with deadline_ms <= now_ms (i.e. step <= target_step) into `out`.
    // Does NOT remove them from the wheel; caller rekeys/erases them as appropriate.
    void collect_due(std::uint64_t now_ms, serakki::slot::SlotVector &out) {
        out.clear();
        const std::uint64_t target_step = now_ms / kStepMs;
        if (active_count_ == 0) {
            horizon_ = target_step;
            return;
        }

        // Advance horizon_ up to target_step FIRST so stale ring slots in [horizon_ .. target_step)
        // move into kOverdueBucket before any far entries are promoted into the ring.
        if (target_step > horizon_) {
            const std::uint64_t diff = target_step - horizon_;
            if (diff == 1) {
                const auto b = static_cast<std::uint16_t>(horizon_ & kWheelMask);
                if (ring_bit(b)) drain_ring_to_overdue(b);
            } else if (diff >= kWheelSize) {
                for (std::size_t w = 0; w < nonempty_mask_.size(); ++w) {
                    std::uint64_t bits = nonempty_mask_[w];
                    while (bits) {
                        const unsigned bit = static_cast<unsigned>(std::countr_zero(bits));
                        bits &= bits - 1;
                        drain_ring_to_overdue(static_cast<std::uint16_t>((w << 6U) | bit));
                    }
                }
            } else {
                for (std::uint64_t i = 0; i < diff; ++i) {
                    const auto b = static_cast<std::uint16_t>((horizon_ + i) & kWheelMask);
                    if (ring_bit(b)) drain_ring_to_overdue(b);
                }
            }
            horizon_ = target_step;
        }

        // Now promote far entries whose due step enters [horizon_, horizon_ + kWheelSize) or overdue.
        if (target_step >= min_far_step_) {
            promote_far(target_step);
        }

        // Collect from overdue bucket and the current target_step ring bucket.
        for (serakki::slot::Slot s : buckets_[kOverdueBucket]) {
            if (loc_[s].deadline_ms <= now_ms) out.push_back(s);
        }
        if (target_step >= horizon_) {
            const auto b = static_cast<std::uint16_t>(target_step & kWheelMask);
            if (ring_bit(b)) {
                for (serakki::slot::Slot s : buckets_[b]) {
                    if (loc_[s].deadline_ms <= now_ms) out.push_back(s);
                }
            }
        }
    }

    // Set wheel horizon on fresh load / rollback. Visits only non-empty buckets with zero heap allocations.
    void reset_horizon(std::uint64_t now_ms) {
        const std::uint64_t new_h = now_ms / kStepMs;
        if (new_h == horizon_) return;
        if (active_count_ == 0) {
            horizon_ = new_h;
            min_far_step_ = std::numeric_limits<std::uint64_t>::max();
            return;
        }
        rebucket_scratch_.clear();
        rebucket_scratch_.reserve(active_count_);
        auto drain = [&](std::uint16_t b) {
            auto &vec = buckets_[b];
            rebucket_scratch_.insert(rebucket_scratch_.end(), vec.begin(), vec.end());
            vec.clear();
        };
        for (std::size_t w = 0; w < nonempty_mask_.size(); ++w) {
            std::uint64_t bits = nonempty_mask_[w];
            nonempty_mask_[w] = 0;
            while (bits) {
                const unsigned bit = static_cast<unsigned>(std::countr_zero(bits));
                bits &= bits - 1;
                drain(static_cast<std::uint16_t>((w << 6U) | bit));
            }
        }
        if (!buckets_[kOverdueBucket].empty()) drain(kOverdueBucket);
        if (!buckets_[kFarBucket].empty()) drain(kFarBucket);

        horizon_ = new_h;
        min_far_step_ = std::numeric_limits<std::uint64_t>::max();
        for (serakki::slot::Slot s : rebucket_scratch_) {
            const std::uint16_t b = bucket_for(loc_[s].deadline_ms);
            place_in_bucket(s, b);
        }
    }

  private:
    [[nodiscard]] bool ring_bit(std::uint16_t b) const noexcept {
        return (nonempty_mask_[b >> 6U] & (std::uint64_t{1} << (b & 63U))) != 0;
    }

    [[nodiscard]] std::uint16_t bucket_for(std::uint64_t deadline_ms) const noexcept {
        const std::uint64_t s = step_of(deadline_ms);
        if (s < horizon_) return kOverdueBucket;
        if (s < horizon_ + kWheelSize) return static_cast<std::uint16_t>(s & kWheelMask);
        return kFarBucket;
    }

    void place_in_bucket(serakki::slot::Slot slot, std::uint16_t b) {
        auto &vec = buckets_[b];
        if (b < kWheelSize && vec.empty()) {
            nonempty_mask_[b >> 6U] |= (std::uint64_t{1} << (b & 63U));
        }
        loc_[slot].bucket = b;
        loc_[slot].index_in_bucket = static_cast<std::uint32_t>(vec.size());
        vec.push_back(slot);
        if (b == kFarBucket) {
            const std::uint64_t s = step_of(loc_[slot].deadline_ms);
            if (s < min_far_step_) min_far_step_ = s;
        }
    }

    void remove_from_bucket(serakki::slot::Slot slot, std::uint16_t b) noexcept {
        auto &vec = buckets_[b];
        const std::uint32_t idx = loc_[slot].index_in_bucket;
        const serakki::slot::Slot last = vec.back();
        vec.pop_back();
        if (idx < vec.size()) {
            vec[idx] = last;
            loc_[last].index_in_bucket = idx;
        }
        if (b < kWheelSize && vec.empty()) {
            nonempty_mask_[b >> 6U] &= ~(std::uint64_t{1} << (b & 63U));
        }
    }

    void drain_ring_to_overdue(std::uint16_t b) {
        auto &vec = buckets_[b];
        while (!vec.empty()) {
            const serakki::slot::Slot s = vec.back();
            vec.pop_back();
            place_in_bucket(s, kOverdueBucket);
        }
        nonempty_mask_[b >> 6U] &= ~(std::uint64_t{1} << (b & 63U));
    }

    void promote_far(std::uint64_t target_step) {
        auto &far = buckets_[kFarBucket];
        std::uint64_t next_min = std::numeric_limits<std::uint64_t>::max();
        std::size_t i = 0;
        while (i < far.size()) {
            const serakki::slot::Slot s = far[i];
            const std::uint64_t ds = step_of(loc_[s].deadline_ms);
            if (ds < target_step + kWheelSize) {
                const serakki::slot::Slot last = far.back();
                far.pop_back();
                if (i < far.size()) {
                    far[i] = last;
                    loc_[last].index_in_bucket = static_cast<std::uint32_t>(i);
                }
                const std::uint16_t dst =
                    ds < horizon_ ? kOverdueBucket : static_cast<std::uint16_t>(ds & kWheelMask);
                place_in_bucket(s, dst);
            } else {
                if (ds < next_min) next_min = ds;
                ++i;
            }
        }
        min_far_step_ = next_min;
    }

    std::vector<serakki::slot::SlotVector> buckets_;
    std::vector<Locator> loc_;
    std::array<std::uint64_t, 8> nonempty_mask_{};
    serakki::slot::SlotVector rebucket_scratch_;
    std::uint32_t active_count_ = 0;
    std::uint64_t horizon_ = 0;
    std::uint64_t min_far_step_ = std::numeric_limits<std::uint64_t>::max();
};

} // namespace neon
