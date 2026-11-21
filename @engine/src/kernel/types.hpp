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

} // namespace neon
