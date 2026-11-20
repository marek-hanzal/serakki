#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/schema/core_config.hpp"
#include "identity/schema/identity.hpp"
#include "identity/schema/location.hpp"

#include <boost/describe.hpp>
#include <optional>
#include <variant>

// The committed gameplay facts of one command, in commit order.
namespace serakki::inline next {
    enum class JobAbortReason : std::uint8_t { owner_removed, player_cancelled };
    BOOST_DESCRIBE_ENUM(JobAbortReason, owner_removed, player_cancelled)
    enum class InteractionVia : std::uint8_t { move };
    BOOST_DESCRIBE_ENUM(InteractionVia, move)
    template <> inline constexpr bool text_enum<JobAbortReason> = true;
    template <> inline constexpr bool text_enum<InteractionVia> = true;

    struct JobStarted {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:started";
        Identity space = 0, job_id = 0, owner_item_id = 0;
        Uid item_uid = 0, production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(JobStarted, (), (space, job_id, owner_item_id, item_uid, production_uid))
    struct JobCompleted {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:completed";
        Identity space = 0, job_id = 0, owner_item_id = 0;
        Uid item_uid = 0, production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(JobCompleted, (), (space, job_id, owner_item_id, item_uid, production_uid))
    struct JobAborted {
        static constexpr std::string_view variant_key = "type", variant_tag = "job:aborted";
        Identity space = 0, job_id = 0, owner_item_id = 0;
        Uid item_uid = 0, production_uid = 0;
        JobAbortReason reason = JobAbortReason::owner_removed;
    };
    BOOST_DESCRIBE_STRUCT(JobAborted, (), (space, job_id, owner_item_id, item_uid, production_uid, reason))
    struct SpaceReset {
        static constexpr std::string_view variant_key = "type", variant_tag = "space:reset";
        Identity space = 0;
        Uid space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(SpaceReset, (), (space, space_uid))
    struct ItemMoved {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:moved";
        Identity item_id = 0;
        Uid item_uid = 0;
        Location previous_location, location;
    };
    BOOST_DESCRIBE_STRUCT(ItemMoved, (), (item_id, item_uid, previous_location, location))
    struct ItemPlaced {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:placed";
        Identity item_id = 0;
        Uid item_uid = 0;
        Location previous_location, location;
        Identity origin_item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(ItemPlaced, (), (item_id, item_uid, previous_location, location, origin_item_id))
    struct ItemSwapped {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:swapped";
        Identity source_item_id = 0;
        Uid source_item_uid = 0;
        Identity target_item_id = 0;
        Uid target_item_uid = 0;
        Location source_location, target_location;
    };
    BOOST_DESCRIBE_STRUCT(
        ItemSwapped,
        (),
        (source_item_id, source_item_uid, target_item_id, target_item_uid, source_location, target_location)
    )
    struct ItemInteracted {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:interacted";
        Identity space = 0, source_item_id = 0;
        Uid source_item_uid = 0;
        Identity target_item_id = 0;
        Uid target_item_uid = 0, interaction_uid = 0;
        config::InteractionSide on = config::InteractionSide::apply;
        std::optional<InteractionVia> via;
        std::optional<Location> target_location;
    };
    BOOST_DESCRIBE_STRUCT(
        ItemInteracted,
        (),
        (space, source_item_id, source_item_uid, target_item_id, target_item_uid, interaction_uid, on, via, target_location)
    )
    struct ItemDisappeared {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:disappeared";
        Identity space = 0, item_id = 0;
        Uid item_uid = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(ItemDisappeared, (), (space, item_id, item_uid, location))
    struct CounterChanged {
        static constexpr std::string_view variant_key = "type", variant_tag = "counter:changed";
        Identity item_id = 0;
        Uid item_uid = 0, counter_uid = 0;
        CounterState previous, state;
    };
    BOOST_DESCRIBE_STRUCT(CounterChanged, (), (item_id, item_uid, counter_uid, previous, state))
    struct ItemRemoved {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:removed";
        StateItem snapshot;
    };
    BOOST_DESCRIBE_STRUCT(ItemRemoved, (), (snapshot))
    struct ItemSpawned {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:spawned";
        Identity item_id = 0;
        Uid item_uid = 0;
        Identity origin_item_id = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(ItemSpawned, (), (item_id, item_uid, origin_item_id, location))
    struct ItemConsumed {
        static constexpr std::string_view variant_key = "type", variant_tag = "item:consumed";
        Identity space = 0, source_item_id = 0, owner_item_id = 0;
        Uid item_uid = 0;
        Location source_location;
    };
    BOOST_DESCRIBE_STRUCT(ItemConsumed, (), (space, source_item_id, owner_item_id, item_uid, source_location))
    struct CurrentSpaceChanged {
        static constexpr std::string_view variant_key = "type", variant_tag = "current-space:changed";
        Identity previous_space = 0, current_space = 0;
        std::optional<Uid> destroyed_space_uid;
    };
    BOOST_DESCRIBE_STRUCT(CurrentSpaceChanged, (), (previous_space, current_space, destroyed_space_uid))

    using Event = std::variant<
        JobStarted,
        JobCompleted,
        JobAborted,
        SpaceReset,
        ItemMoved,
        ItemPlaced,
        ItemSwapped,
        ItemInteracted,
        ItemDisappeared,
        CounterChanged,
        ItemRemoved,
        ItemSpawned,
        ItemConsumed,
        CurrentSpaceChanged>;
} // namespace serakki::inline next
