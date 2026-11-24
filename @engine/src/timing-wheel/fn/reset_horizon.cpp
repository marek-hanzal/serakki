#include "timing-wheel/fn/reset_horizon.hpp"

#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "timing-wheel/fn/bucket.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "timing-wheel/schema/locator.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <vector>

namespace serakki::timing::wheel {

    void set_deadline_deferred(Wheel &wheel, slot::Slot slot, time::Milliseconds deadline_ms) {
        if (slot >= wheel.locators.size() || wheel.locators[slot].bucket == kAbsentBucket) {
            insert(wheel, slot, deadline_ms);
            return;
        }
        wheel.locators[slot].deadline_ms = deadline_ms;
    }

    void reset_horizon(Wheel &wheel, time::Milliseconds now_ms) {
        const std::uint64_t new_horizon = now_ms / simulation::kStepMs;
        if (new_horizon == wheel.horizon_step) {
            return;
        }
        if (wheel.active_count == 0) {
            wheel.horizon_step = new_horizon;
            wheel.min_far_step = std::numeric_limits<std::uint64_t>::max();
            return;
        }

        wheel.rebucket_scratch.clear();
        wheel.rebucket_scratch.reserve(wheel.active_count);
        auto drain = [&](std::uint16_t bucket_index) {
            auto &slots = wheel.buckets[bucket_index];
            wheel.rebucket_scratch.insert(wheel.rebucket_scratch.end(), slots.begin(), slots.end());
            slots.clear();
        };
        for (std::size_t word_index = 0; word_index < wheel.nonempty_mask.size(); ++word_index) {
            std::uint64_t bits = wheel.nonempty_mask[word_index];
            wheel.nonempty_mask[word_index] = 0;
            while (bits) {
                const unsigned bit_index = static_cast<unsigned>(std::countr_zero(bits));
                bits &= bits - 1;
                drain(static_cast<std::uint16_t>((word_index << 6U) | bit_index));
            }
        }
        if (!wheel.buckets[kOverdueBucket].empty()) {
            drain(kOverdueBucket);
        }
        if (!wheel.buckets[kFarBucket].empty()) {
            drain(kFarBucket);
        }

        wheel.horizon_step = new_horizon;
        wheel.min_far_step = std::numeric_limits<std::uint64_t>::max();
        for (slot::Slot slot : wheel.rebucket_scratch) {
            bucket::place(wheel, slot, bucket::index_for(wheel, wheel.locators[slot].deadline_ms));
        }
    }

} // namespace serakki::timing::wheel
