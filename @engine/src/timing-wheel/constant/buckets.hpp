#pragma once

#include <cstdint>

namespace serakki::timing::wheel {

    /* The ring covers 512 consecutive simulation steps. */
    inline constexpr std::uint32_t kRingSize = 512;
    inline constexpr std::uint32_t kRingMask = kRingSize - 1;

    /* Deadlines outside the ring have dedicated buckets on either side. */
    inline constexpr std::uint16_t kOverdueBucket = static_cast<std::uint16_t>(kRingSize);
    inline constexpr std::uint16_t kFarBucket = static_cast<std::uint16_t>(kRingSize + 1);

    /* A slot with this locator has no scheduled deadline. */
    inline constexpr std::uint16_t kAbsentBucket = 0xffffU;

} // namespace serakki::timing::wheel
