#pragma once

#include "runtime_identity/schema/identity_text.hpp"

#include <cstdint>
#include <variant>

namespace serakki {
struct ItemHold {
    IdentityText item_id, hold_id;
};
enum class HoldUnavailableReason : std::uint8_t {
    source_missing,
    definition_changed,
    source_moved,
    already_held
};
struct HoldUnavailable {
    HoldUnavailableReason reason;
    IdentityText hold_id;
};
using HoldResult = std::variant<ItemHold, HoldUnavailable>;
enum class ReleaseNoopReason : std::uint8_t {
    source_retired,
    already_released,
    successor_owns_hold
};
struct ReleaseNoop {
    ReleaseNoopReason reason;
    IdentityText hold_id;
};
struct Released {};
using ReleaseResult = std::variant<Released, ReleaseNoop>;
} // namespace serakki
