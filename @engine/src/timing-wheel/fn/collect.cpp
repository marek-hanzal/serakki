#include "timing-wheel/fn/collect.hpp"

#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "timing-wheel/fn/bucket.hpp"
#include "timing-wheel/schema/locator.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <vector>

namespace serakki::timing::wheel {
    namespace {

        /* Tests the bit before visiting a ring bucket on a Tick or time jump. */
        [[nodiscard]] bool occupied(const Wheel &wheel, std::uint16_t bucket_index) noexcept {
            return (wheel.nonempty_mask[bucket_index >> 6U] & bucket::bit(bucket_index)) != 0;
        }

        /* Evacuates a passed ring bucket in reverse entry order before the ring wraps. */
        void drain_to_overdue(Wheel &wheel, std::uint16_t bucket_index) {
            auto &slots = wheel.buckets[bucket_index];
            while (!slots.empty()) {
                const slot::Slot slot = slots.back();
                slots.pop_back();
                bucket::place(wheel, slot, kOverdueBucket);
            }
            wheel.nonempty_mask[bucket_index >> 6U] &= ~bucket::bit(bucket_index);
        }

        /* Moves now-visible far slots to the ring or overdue and sets the next scan step. */
        void promote_far(Wheel &wheel, std::uint64_t target_step) {
            auto &far_slots = wheel.buckets[kFarBucket];
            std::uint64_t next_min_step = std::numeric_limits<std::uint64_t>::max();
            std::size_t position = 0;
            while (position < far_slots.size()) {
                const slot::Slot slot = far_slots[position];
                const std::uint64_t step = bucket::due_step(wheel.locators[slot].deadline_ms);
                if (step < target_step + kRingSize) {
                    const slot::Slot last = far_slots.back();
                    far_slots.pop_back();
                    if (position < far_slots.size()) {
                        far_slots[position] = last;
                        wheel.locators[last].index_in_bucket = static_cast<std::uint32_t>(position);
                    }
                    const std::uint16_t destination =
                        step < wheel.horizon_step ? kOverdueBucket : static_cast<std::uint16_t>(step & kRingMask);
                    bucket::place(wheel, slot, destination);
                } else {
                    if (step < next_min_step) {
                        next_min_step = step;
                    }
                    ++position;
                }
            }
            wheel.min_far_step = next_min_step;
        }

    } // namespace

    void collect(Wheel &wheel, time::Milliseconds now_ms, slot::SlotVector &due_slots) {
        due_slots.clear();
        const std::uint64_t target_step = now_ms / simulation::kStepMs;
        if (wheel.active_count == 0) {
            wheel.horizon_step = target_step;
            return;
        }

        /*
         * Drain passed ring buckets before promoting far deadlines. A reused
         * bucket can then hold only the entries for the new step.
         */
        if (target_step > wheel.horizon_step) {
            const std::uint64_t steps_advanced = target_step - wheel.horizon_step;
            if (steps_advanced == 1) {
                const auto bucket_index = static_cast<std::uint16_t>(wheel.horizon_step & kRingMask);
                if (occupied(wheel, bucket_index)) {
                    drain_to_overdue(wheel, bucket_index);
                }
            } else if (steps_advanced >= kRingSize) {
                for (std::size_t word_index = 0; word_index < wheel.nonempty_mask.size(); ++word_index) {
                    std::uint64_t bits = wheel.nonempty_mask[word_index];
                    while (bits) {
                        const unsigned bit_index = static_cast<unsigned>(std::countr_zero(bits));
                        bits &= bits - 1;
                        drain_to_overdue(wheel, static_cast<std::uint16_t>((word_index << 6U) | bit_index));
                    }
                }
            } else {
                for (std::uint64_t offset = 0; offset < steps_advanced; ++offset) {
                    const auto bucket_index = static_cast<std::uint16_t>((wheel.horizon_step + offset) & kRingMask);
                    if (occupied(wheel, bucket_index)) {
                        drain_to_overdue(wheel, bucket_index);
                    }
                }
            }
            wheel.horizon_step = target_step;
        }

        if (target_step >= wheel.min_far_step) {
            promote_far(wheel, target_step);
        }

        for (slot::Slot slot : wheel.buckets[kOverdueBucket]) {
            if (wheel.locators[slot].deadline_ms <= now_ms) {
                due_slots.push_back(slot);
            }
        }
        if (target_step >= wheel.horizon_step) {
            const auto bucket_index = static_cast<std::uint16_t>(target_step & kRingMask);
            if (occupied(wheel, bucket_index)) {
                for (slot::Slot slot : wheel.buckets[bucket_index]) {
                    if (wheel.locators[slot].deadline_ms <= now_ms) {
                        due_slots.push_back(slot);
                    }
                }
            }
        }
    }

} // namespace serakki::timing::wheel
