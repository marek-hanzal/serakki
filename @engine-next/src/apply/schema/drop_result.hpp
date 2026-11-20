#pragma once

#include "config/schema/core_config.hpp"
#include "identity/schema/location.hpp"
#include "wire/fn/typescript.hpp"
#include "wire/type/nullable.hpp"

#include <boost/describe.hpp>
#include <optional>
#include <variant>

// What a player's drop did: a move, a swap, an interaction, nothing, or a
// rejection with its reason. A rejected or ignored drop writes nothing but the
// release of the hold it carried.
namespace serakki::inline next {
    struct Moved {
        Identity item_id = 0, revision = 0;
        Location previous_location, location;
    };
    BOOST_DESCRIBE_STRUCT(Moved, (), (item_id, revision, previous_location, location))
    struct DropMoved {
        static constexpr std::string_view variant_key = "kind";
        static constexpr std::uint32_t variant_tag = 1;
        Identity item_id = 0, revision = 0;
        Location previous_location, location;
    };
    BOOST_DESCRIBE_STRUCT(DropMoved, (), (item_id, revision, previous_location, location))
    struct DropSwapped {
        static constexpr std::string_view variant_key = "kind";
        static constexpr std::uint32_t variant_tag = 2;
        Moved source, target;
    };
    BOOST_DESCRIBE_STRUCT(DropSwapped, (), (source, target))
    struct InteractedCurrent {
        Identity item_id = 0;
        Uid item_uid = 0;
        Identity revision = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(InteractedCurrent, (), (item_id, item_uid, revision, location))
    struct InteractedSource {
        Identity item_id = 0, previous_revision = 0;
        Location previous_location;
        Nullable<InteractedCurrent> current;
    };
    BOOST_DESCRIBE_STRUCT(InteractedSource, (), (item_id, previous_revision, previous_location, current))
    struct InteractedTarget {
        Identity item_id = 0, previous_revision = 0;
        Location previous_location;
        Nullable<InteractedCurrent> current;
        Uid item_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(InteractedTarget, (), (item_id, previous_revision, previous_location, current, item_uid))
    struct DropInteracted {
        static constexpr std::string_view variant_key = "kind";
        static constexpr std::uint32_t variant_tag = 3;
        Uid interaction_uid = 0;
        config::InteractionSide on = config::InteractionSide::apply;
        InteractedSource source;
        InteractedTarget target;
    };
    BOOST_DESCRIBE_STRUCT(DropInteracted, (), (interaction_uid, on, source, target))
    enum class IgnoredReason : std::uint8_t { same_location };
    BOOST_DESCRIBE_ENUM(IgnoredReason, same_location)
    template <> inline constexpr bool text_enum<IgnoredReason> = true;
    struct DropIgnored {
        static constexpr std::string_view variant_key = "kind";
        static constexpr std::uint32_t variant_tag = 4;
        IgnoredReason reason = IgnoredReason::same_location;
        Identity item_id = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(DropIgnored, (), (reason, item_id, location))
    enum class RejectReason : std::uint8_t { occupied = 1, blocked = 2, stale_source = 3, stale_target = 4, invalid_target = 5 };
    BOOST_DESCRIBE_ENUM(RejectReason, occupied, blocked, stale_source, stale_target, invalid_target)
    struct DropRejected {
        static constexpr std::string_view variant_key = "kind";
        static constexpr std::uint32_t variant_tag = 5;
        RejectReason reason = RejectReason::occupied;
        Identity item_id = 0;
        std::optional<Identity> target_item_id;
    };
    BOOST_DESCRIBE_STRUCT(DropRejected, (), (reason, item_id, target_item_id))
    using DropResult = std::variant<DropMoved, DropSwapped, DropInteracted, DropIgnored, DropRejected>;
} // namespace serakki::inline next
