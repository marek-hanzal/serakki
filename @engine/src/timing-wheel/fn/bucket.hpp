#pragma once

#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "timing-wheel/schema/locator.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <array>
#include <cstdint>
#include <vector>

namespace serakki::timing::wheel::bucket {

    /* A deadline matures at the first simulation step at or after its exact time. */
    [[nodiscard]] inline std::uint64_t due_step(time::Milliseconds deadline_ms) noexcept {
        return deadline_ms == 0 ? 0 : (deadline_ms + (simulation::kStepMs - 1)) / simulation::kStepMs;
    }

    /* Chooses the ring or overflow bucket for the wheel's current horizon. */
    [[nodiscard]] inline std::uint16_t index_for(const Wheel &wheel, time::Milliseconds deadline_ms) noexcept {
        const std::uint64_t step = due_step(deadline_ms);
        if (step < wheel.horizon_step) {
            return kOverdueBucket;
        }
        if (step < wheel.horizon_step + kRingSize) {
            return static_cast<std::uint16_t>(step & kRingMask);
        }
        return kFarBucket;
    }

    /* Bit within the mask word for one ring bucket. */
    [[nodiscard]] inline std::uint64_t bit(std::uint16_t bucket_index) noexcept {
        return std::uint64_t{1} << (bucket_index & 63U);
    }

    /* Appends a slot with an assigned deadline and updates its reverse index. */
    inline void place(Wheel &wheel, slot::Slot slot, std::uint16_t bucket_index) {
        auto &slots = wheel.buckets[bucket_index];
        if (bucket_index < kRingSize && slots.empty()) {
            wheel.nonempty_mask[bucket_index >> 6U] |= bit(bucket_index);
        }
        auto &locator = wheel.locators[slot];
        locator.bucket = bucket_index;
        locator.index_in_bucket = static_cast<std::uint32_t>(slots.size());
        slots.push_back(slot);
        if (bucket_index == kFarBucket) {
            const std::uint64_t step = due_step(locator.deadline_ms);
            if (step < wheel.min_far_step) {
                wheel.min_far_step = step;
            }
        }
    }

} // namespace serakki::timing::wheel::bucket
