#pragma once

#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "timing-wheel/fn/bucket.hpp"
#include "timing-wheel/schema/locator.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace serakki::timing::wheel::bucket {

    /*
     * Detaches a scheduled slot. The last entry fills its position to keep
     * bucket removal independent of the number of slots in the bucket.
     */
    inline void remove(Wheel &wheel, slot::Slot slot, std::uint16_t bucket_index) noexcept {
        auto &slots = wheel.buckets[bucket_index];
        const std::uint32_t position = wheel.locators[slot].index_in_bucket;
        const slot::Slot last = slots.back();
        slots.pop_back();
        if (position < slots.size()) {
            slots[position] = last;
            wheel.locators[last].index_in_bucket = position;
        }
        if (bucket_index < kRingSize && slots.empty()) {
            wheel.nonempty_mask[bucket_index >> 6U] &= ~bit(bucket_index);
        }
    }

} // namespace serakki::timing::wheel::bucket

namespace serakki::timing::wheel {

    /* Grows the reverse index so a newly allocated Session slot can be scheduled. */
    [[nodiscard]] inline Locator &ensure_locator(Wheel &wheel, slot::Slot slot) {
        if (slot >= wheel.locators.size()) {
            wheel.locators.resize(static_cast<std::size_t>(slot) + 1);
        }
        return wheel.locators[slot];
    }

    inline void rekey(Wheel &wheel, slot::Slot slot, time::Milliseconds deadline_ms);

    /* Registers a deadline for a Session slot or updates a deadline already on the wheel. */
    inline void insert(Wheel &wheel, slot::Slot slot, time::Milliseconds deadline_ms) {
        auto &locator = ensure_locator(wheel, slot);
        if (locator.bucket != kAbsentBucket) {
            rekey(wheel, slot, deadline_ms);
            return;
        }
        locator.deadline_ms = deadline_ms;
        bucket::place(wheel, slot, bucket::index_for(wheel, deadline_ms));
        ++wheel.active_count;
    }

    /*
     * Moves a slot to its next deadline. Slots that remain in the same bucket
     * keep their position. An unscheduled slot is inserted.
     */
    inline void rekey(Wheel &wheel, slot::Slot slot, time::Milliseconds deadline_ms) {
        auto &locator = ensure_locator(wheel, slot);
        if (locator.bucket == kAbsentBucket) {
            insert(wheel, slot, deadline_ms);
            return;
        }
        const std::uint16_t new_bucket = bucket::index_for(wheel, deadline_ms);
        locator.deadline_ms = deadline_ms;
        if (new_bucket == locator.bucket) {
            if (new_bucket == kFarBucket) {
                const std::uint64_t step = bucket::due_step(deadline_ms);
                if (step < wheel.min_far_step) {
                    wheel.min_far_step = step;
                }
            }
            return;
        }
        bucket::remove(wheel, slot, locator.bucket);
        bucket::place(wheel, slot, new_bucket);
    }

    /* Removes the slot's deadline. An already-unscheduled slot needs no repair. */
    inline void erase(Wheel &wheel, slot::Slot slot) noexcept {
        if (slot >= wheel.locators.size()) {
            return;
        }
        auto &locator = wheel.locators[slot];
        const std::uint16_t bucket_index = locator.bucket;
        if (bucket_index == kAbsentBucket) {
            return;
        }
        bucket::remove(wheel, slot, bucket_index);
        locator.bucket = kAbsentBucket;
        locator.index_in_bucket = 0;
        --wheel.active_count;
    }

} // namespace serakki::timing::wheel
