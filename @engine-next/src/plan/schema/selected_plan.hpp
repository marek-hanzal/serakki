#pragma once

#include "config/schema/core_config.hpp"
#include "identity/schema/location.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"
#include "world/service/world_read.hpp"

#include <optional>
#include <variant>
#include <vector>

// A selected Outcome: the effects one plan applies, chosen with every draw made
// and every reference resolved. Selection reads the frame's reads only.
namespace serakki::inline next {
    // Who runs a plan and what it reads: the population, Self and context reads
    // (as of the plan's start), Self, the origin Conditions measure from, the
    // anchor placements start from, the interaction target and the Item
    // definition whose Conditions gate it.
    struct OutcomeFrame {
        WorldRead population, self_world, context;
        std::uint32_t self = no_row;
        Identity subject = 0;
        std::optional<Location> origin;
        Location anchor;
        Identity interaction_target = 0;
        std::uint32_t author = 0;
    };

    // Where a drop goes, resolved at selection: the anchor (none), a captured
    // Space (previous, parent), a root Space definition (space) or an owner's
    // inventory definition.
    struct Destination {
        enum class Kind : std::uint8_t { none, previous, parent, space, inventory };
        Kind kind = Kind::none;
        Identity space = 0, owner = 0;
        Uid room = 0;
        // The inventory owner is Self rather than the interaction target.
        bool self_owner = false;
    };

    struct SelectedCounter {
        Identity item = 0;
        std::uint32_t row = no_row;
        Uid item_uid = 0, counter_uid = 0;
        CounterValue delta;
    };
    struct SelectedTransfer {
        Identity item = 0;
        Uid counter_uid = 0;
    };
    struct SelectedTime {
        GameTime time;
    };
    struct SelectedAtmosphere {
        Identity space = 0;
        Uid atmosphere_uid = 0;
        double duration = 0;
    };
    struct SelectedPlaylist {
        Uid playlist_uid = 0;
    };
    struct SelectedRemove {
        Identity item = 0;
    };
    struct SelectedReplace {
        Identity item = 0;
        Uid item_uid = 0;
    };
    struct SelectedMove {
        Identity item = 0;
        std::uint32_t definition = 0;
        std::optional<config::Selector> target;
    };
    // An Order candidate as selection saw it.
    struct OrderCandidate {
        Identity item = 0;
        std::uint32_t row = no_row, definition = 0;
        Location location;
    };
    struct SelectedOrder {
        std::uint32_t recipe = 0;
        bool self = false;
        std::vector<OrderCandidate> candidates;
    };
    struct SelectedSpawn {
        Uid item_uid = 0;
        std::uint64_t quantity = 0;
        config::Placement placement = config::Placement::drop;
        Destination destination;
        std::optional<config::PositionTarget> target;
    };
    struct SelectedSelfDrop {
        Identity item = 0;
        config::Placement placement = config::Placement::drop;
        Destination destination;
    };
    struct SelectedNavigation {
        enum class Kind : std::uint8_t { previous, space, inventory };
        Kind kind = Kind::previous;
        Identity instance = 0, owner = 0;
        Uid room = 0;
    };
    struct SelectedSpaceReset {
        Identity space = 0;
        Uid room = 0, target_uid = 0;
    };
    using SelectedEffect = std::variant<SelectedCounter, SelectedTransfer, SelectedTime, SelectedAtmosphere,
                                        SelectedPlaylist, SelectedRemove, SelectedReplace, SelectedMove, SelectedOrder,
                                        SelectedSpawn, SelectedSelfDrop, SelectedNavigation, SelectedSpaceReset>;

    struct SelectedPlan {
        std::vector<SelectedEffect> effects;
        // A plan of Self Counter changes only applies without a savepoint.
        bool packet = false;
        // Self as selection observed it; 0 without Self.
        Identity origin_item = 0;
        std::uint32_t origin_row = no_row, origin_definition = 0;
        // The origin Space, or 0 without an origin.
        Location origin;
    };
} // namespace serakki::inline next
