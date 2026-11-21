#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <limits>

namespace neon {

using DefIdx = std::uint32_t;

inline constexpr serakki::identity::Identity kMaxSafeInt = 9'007'199'254'740'991ULL;
inline constexpr serakki::slot::Slot kNoSlot = std::numeric_limits<serakki::slot::Slot>::max();
inline constexpr DefIdx kNoDef = std::numeric_limits<DefIdx>::max();
inline constexpr std::uint32_t kStepMs = 100;
inline constexpr std::uint32_t kMaxBoardDim = 64;
inline constexpr std::uint16_t kMoveAllowance = 128;

struct ItemHandle {
    serakki::slot::Slot slot = kNoSlot;
    std::uint32_t gen = 0;
    explicit constexpr operator bool() const noexcept { return slot != kNoSlot; }
    friend constexpr bool operator==(ItemHandle, ItemHandle) noexcept = default;
};

struct JobHandle {
    serakki::slot::Slot slot = kNoSlot;
    serakki::identity::Identity id = 0;
    explicit constexpr operator bool() const noexcept { return slot != kNoSlot; }
    friend constexpr bool operator==(JobHandle, JobHandle) noexcept = default;
};

} // namespace neon
