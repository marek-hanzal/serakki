#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>
#include <limits>

namespace neon {

using DefUid = std::uint32_t;
using Slot = std::uint32_t;
using DefIdx = std::uint32_t;

inline constexpr serakki::identity::Identity kMaxSafeInt = 9'007'199'254'740'991ULL;
inline constexpr Slot kNoSlot = std::numeric_limits<Slot>::max();
inline constexpr DefIdx kNoDef = std::numeric_limits<DefIdx>::max();
inline constexpr std::uint32_t kStepMs = 100;
inline constexpr std::uint32_t kMaxBoardDim = 64;
inline constexpr std::uint16_t kMoveAllowance = 128;

struct GridPos {
    std::uint64_t x = 0;
    std::uint64_t y = 0;
    friend constexpr bool operator==(GridPos, GridPos) noexcept = default;
};

struct BoardLoc {
    serakki::identity::Identity space = 0;
    std::uint64_t x = 0;
    std::uint64_t y = 0;
    friend constexpr bool operator==(BoardLoc, BoardLoc) noexcept = default;
};

struct ItemHandle {
    Slot slot = kNoSlot;
    std::uint32_t gen = 0;
    explicit constexpr operator bool() const noexcept { return slot != kNoSlot; }
    friend constexpr bool operator==(ItemHandle, ItemHandle) noexcept = default;
};

struct JobHandle {
    Slot slot = kNoSlot;
    serakki::identity::Identity id = 0;
    explicit constexpr operator bool() const noexcept { return slot != kNoSlot; }
    friend constexpr bool operator==(JobHandle, JobHandle) noexcept = default;
};

} // namespace neon
