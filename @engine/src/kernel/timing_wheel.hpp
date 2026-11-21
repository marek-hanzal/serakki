#pragma once

#include "kernel/types.hpp"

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
        horizon_ = 0;
        min_far_step_ = std::numeric_limits<std::uint64_t>::max();
    }

    void ensure_slot(Slot slot) {
        if (slot >= loc_.size()) loc_.resize(static_cast<std::size_t>(slot) + 1);
    }

    [[nodiscard]] bool contains(Slot slot) const noexcept {
        return slot < loc_.size() && loc_[slot].bucket != kAbsentBucket;
    }

    [[nodiscard]] std::uint64_t deadline(Slot slot) const noexcept {
        return loc_[slot].deadline_ms;
    }

    [[nodiscard]] static std::uint64_t step_of(std::uint64_t deadline_ms) noexcept {
        return deadline_ms == 0 ? 0 : (deadline_ms + (kStepMs - 1)) / kStepMs;
    }

    void insert(Slot slot, std::uint64_t deadline_ms) {
        ensure_slot(slot);
        auto &loc = loc_[slot];
        if (loc.bucket != kAbsentBucket) {
            rekey(slot, deadline_ms);
            return;
        }
        loc.deadline_ms = deadline_ms;
        const std::uint16_t b = bucket_for(deadline_ms);
        place_in_bucket(slot, b);
    }

    void erase(Slot slot) noexcept {
        if (slot >= loc_.size()) return;
        auto &loc = loc_[slot];
        const std::uint16_t b = loc.bucket;
        if (b == kAbsentBucket) return;
        auto &vec = buckets_[b];
        const std::uint32_t idx = loc.index_in_bucket;
        const Slot last = vec.back();
        vec.pop_back();
        if (idx < vec.size()) {
            vec[idx] = last;
            loc_[last].index_in_bucket = idx;
        }
        loc.bucket = kAbsentBucket;
        loc.index_in_bucket = 0;
    }

    void rekey(Slot slot, std::uint64_t new_deadline_ms) {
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
        // Remove from old bucket.
        {
            auto &old_vec = buckets_[loc.bucket];
            const std::uint32_t idx = loc.index_in_bucket;
            const Slot last = old_vec.back();
            old_vec.pop_back();
            if (idx < old_vec.size()) {
                old_vec[idx] = last;
                loc_[last].index_in_bucket = idx;
            }
        }
        place_in_bucket(slot, new_b);
    }

    // Collects all slots with deadline_ms <= now_ms (i.e. step <= target_step) into `out`.
    // Does NOT remove them from the wheel; caller rekeys/erases them as appropriate.
    void collect_due(std::uint64_t now_ms, std::vector<Slot> &out) {
        out.clear();
        const std::uint64_t target_step = now_ms / kStepMs;

        // Advance horizon_ up to target_step FIRST so stale ring slots in [horizon_ .. target_step)
        // move into kOverdueBucket before any far entries are promoted into the ring.
        if (target_step > horizon_) {
            const std::uint64_t move_count =
                (target_step - horizon_) > kWheelSize ? kWheelSize : (target_step - horizon_);
            for (std::uint64_t i = 0; i < move_count; ++i) {
                const auto b = static_cast<std::uint16_t>((horizon_ + i) & kWheelMask);
                auto &vec = buckets_[b];
                while (!vec.empty()) {
                    const Slot s = vec.back();
                    vec.pop_back();
                    place_in_bucket(s, kOverdueBucket);
                }
            }
            horizon_ = target_step;
        }

        // Now promote far entries whose due step enters [horizon_, horizon_ + kWheelSize) or overdue.
        if (target_step >= min_far_step_) {
            promote_far(target_step);
        }

        // Collect from overdue bucket and the current target_step ring bucket.
        for (Slot s : buckets_[kOverdueBucket]) {
            if (loc_[s].deadline_ms <= now_ms) out.push_back(s);
        }
        if (target_step >= horizon_) {
            const auto b = static_cast<std::uint16_t>(target_step & kWheelMask);
            for (Slot s : buckets_[b]) {
                if (loc_[s].deadline_ms <= now_ms) out.push_back(s);
            }
        }
    }

    // Set wheel horizon on fresh load / rollback.
    void reset_horizon(std::uint64_t now_ms) {
        const std::uint64_t new_h = now_ms / kStepMs;
        if (new_h == horizon_) return;
        // Re-bucket all active entries around new_h.
        std::vector<Slot> all;
        for (auto &vec : buckets_) {
            for (Slot s : vec) all.push_back(s);
            vec.clear();
        }
        horizon_ = new_h;
        min_far_step_ = std::numeric_limits<std::uint64_t>::max();
        for (Slot s : all) {
            const std::uint16_t b = bucket_for(loc_[s].deadline_ms);
            place_in_bucket(s, b);
        }
    }

  private:
    [[nodiscard]] std::uint16_t bucket_for(std::uint64_t deadline_ms) const noexcept {
        const std::uint64_t s = step_of(deadline_ms);
        if (s < horizon_) return kOverdueBucket;
        if (s < horizon_ + kWheelSize) return static_cast<std::uint16_t>(s & kWheelMask);
        return kFarBucket;
    }

    void place_in_bucket(Slot slot, std::uint16_t b) {
        auto &vec = buckets_[b];
        loc_[slot].bucket = b;
        loc_[slot].index_in_bucket = static_cast<std::uint32_t>(vec.size());
        vec.push_back(slot);
        if (b == kFarBucket) {
            const std::uint64_t s = step_of(loc_[slot].deadline_ms);
            if (s < min_far_step_) min_far_step_ = s;
        }
    }

    void promote_far(std::uint64_t target_step) {
        auto &far = buckets_[kFarBucket];
        std::uint64_t next_min = std::numeric_limits<std::uint64_t>::max();
        std::size_t i = 0;
        while (i < far.size()) {
            const Slot s = far[i];
            const std::uint64_t ds = step_of(loc_[s].deadline_ms);
            if (ds < target_step + kWheelSize) {
                // Swap-remove from far.
                const Slot last = far.back();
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

    std::vector<std::vector<Slot>> buckets_;
    std::vector<Locator> loc_;
    std::uint64_t horizon_ = 0;
    std::uint64_t min_far_step_ = std::numeric_limits<std::uint64_t>::max();
};

} // namespace neon
