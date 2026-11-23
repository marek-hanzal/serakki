#pragma once

#include "identity/schema/identity.hpp"
#include "condition/schema/result.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <expected>
#include <string>
#include <variant>

namespace neon {

struct HeldRefusal {
    serakki::identity::Identity item = 0;
};

struct OrderRefusal {};

enum class MoveBlockReason : std::uint8_t { no_route, no_interaction };

struct MoveRefusal {
    MoveBlockReason reason = MoveBlockReason::no_route;
};

struct FullRefusal {};

struct SpaceRefusal {
    serakki::identity::Identity space = 0;
    serakki::uid::Uid def_uid = 0;
};

enum class DestFailReason : std::uint8_t { missing_owner, missing_previous, self_inventory, full };

struct DestRefusal {
    DestFailReason reason = DestFailReason::full;
};

struct InteractionRefusal {
    serakki::uid::Uid rule_uid = 0;
    bool receiver = false;
    serakki::identity::Identity changed_item = 0;
    serakki::condition::Result condition{};
};

using RefusalReason = std::variant<
    HeldRefusal,
    OrderRefusal,
    MoveRefusal,
    FullRefusal,
    SpaceRefusal,
    DestRefusal,
    InteractionRefusal>;

struct OutcomeRefusal {
    RefusalReason reason;
    std::string message;
};

using OutcomeStatus = std::expected<void, OutcomeRefusal>;


} // namespace neon
