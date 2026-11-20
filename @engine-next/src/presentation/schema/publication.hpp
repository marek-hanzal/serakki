#pragma once

#include "view/schema/view.hpp"

#include <array>
#include <boost/describe.hpp>
#include <cstdint>
#include <optional>
#include <variant>
#include <vector>

// What one publication read hands the Game: the stamps it is consumed by, the
// views the player observes and the hints that animate the Board between two
// publications.
namespace serakki::inline next {
    // The Board the host last published, as `[id, itemUid, materialUid]` actors.
    struct PreviousBoard {
        std::uint64_t board_epoch = 0;
        Identity space = 0;
        std::vector<std::array<std::uint64_t, 3>> actors;
    };
    BOOST_DESCRIBE_STRUCT(PreviousBoard, (), (board_epoch, space, actors))

    enum class Sound : std::uint8_t {
        job__started,
        job__completed,
        job__aborted,
        item__consumed,
        item__interacted,
        item__spawned,
        item__placed,
        item__moved,
        item__swapped,
        item__disappeared,
        current_space__changed,
    };
    BOOST_DESCRIBE_ENUM(
        Sound,
        job__started,
        job__completed,
        job__aborted,
        item__consumed,
        item__interacted,
        item__spawned,
        item__placed,
        item__moved,
        item__swapped,
        item__disappeared,
        current_space__changed
    )
    template <> inline constexpr bool text_enum<Sound> = true;

    struct Appearance {
        Uid item_uid = 0, material_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(Appearance, (), (item_uid, material_uid))
    struct HintActor {
        Identity item_id = 0;
        Location location;
        Appearance appearance;
    };
    BOOST_DESCRIBE_STRUCT(HintActor, (), (item_id, location, appearance))
    struct HintOrigin {
        Identity item_id = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(HintOrigin, (), (item_id, location))

    struct ProductionStartedHint {
        static constexpr std::string_view variant_key = "kind", variant_tag = "production-started";
        std::uint64_t sequence = 0;
        Identity space = 0, owner_item_id = 0;
        Uid production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ProductionStartedHint, (), (sequence, space, owner_item_id, production_uid))
    struct MaterialConsumedHint {
        static constexpr std::string_view variant_key = "kind", variant_tag = "material-consumed";
        std::uint64_t sequence = 0;
        Identity space = 0, source_item_id = 0, owner_item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(MaterialConsumedHint, (), (sequence, space, source_item_id, owner_item_id))
    struct MoveContactHint {
        static constexpr std::string_view variant_key = "kind", variant_tag = "move-contact";
        std::uint64_t sequence = 0;
        Identity space = 0;
        HintActor source, target;
    };
    BOOST_DESCRIBE_STRUCT(MoveContactHint, (), (sequence, space, source, target))
    struct PlacementOriginHint {
        static constexpr std::string_view variant_key = "kind", variant_tag = "placement-origin";
        std::uint64_t sequence = 0;
        Identity space = 0;
        HintActor item;
        std::optional<HintOrigin> origin;
    };
    BOOST_DESCRIBE_STRUCT(PlacementOriginHint, (), (sequence, space, item, origin))
    struct AudioHint {
        static constexpr std::string_view variant_key = "kind", variant_tag = "audio";
        std::uint64_t sequence = 0;
        Identity space = 0;
        Sound event = Sound::job__started;
        double strength = 1;
    };
    BOOST_DESCRIBE_STRUCT(AudioHint, (), (sequence, space, event, strength))
    using Hint =
        std::variant<ProductionStartedHint, MaterialConsumedHint, MoveContactHint, PlacementOriginHint, AudioHint>;

    // The interaction a lease shows.
    struct Assistance {
        bool enabled = false;
        std::vector<Identity> candidate_item_ids;
    };
    BOOST_DESCRIBE_STRUCT(Assistance, (), (enabled, candidate_item_ids))
    struct ActiveInteraction {
        static constexpr std::string_view variant_key = "state", variant_tag = "active";
        std::uint64_t interaction_id = 0;
        Identity source_item_id = 0;
        std::uint64_t target_revision = 0;
        // The drop kind a release would produce now, 1 move to 5 reject.
        Nullable<std::uint8_t> preview;
        Assistance assistance;
    };
    BOOST_DESCRIBE_STRUCT(ActiveInteraction, (), (interaction_id, source_item_id, target_revision, preview, assistance))
    enum class InvalidationReason : std::uint8_t { source_unavailable, source_moved };
    BOOST_DESCRIBE_ENUM(InvalidationReason, source_unavailable, source_moved)
    template <> inline constexpr bool text_enum<InvalidationReason> = true;
    struct InvalidatedInteraction {
        static constexpr std::string_view variant_key = "state", variant_tag = "invalidated";
        std::uint64_t interaction_id = 0;
        InvalidationReason reason = InvalidationReason::source_unavailable;
    };
    BOOST_DESCRIBE_STRUCT(InvalidatedInteraction, (), (interaction_id, reason))
    using InteractionView = std::variant<ActiveInteraction, InvalidatedInteraction>;

    struct PublishedView {
        Nullable<Board> board;
        Nullable<Detail> detail;
        Nullable<InteractionView> interaction;
        std::vector<Hint> hints;
    };
    BOOST_DESCRIBE_STRUCT(PublishedView, (), (board, detail, interaction, hints))
    struct NavigationChange {
        std::uint64_t sequence = 0;
    };
    BOOST_DESCRIBE_STRUCT(NavigationChange, (), (sequence))
    struct Publication {
        std::uint64_t read_sequence = 0, view_revision = 0, simulation_step = 0;
        bool reset = false;
        std::uint64_t reset_revision = 0;
        Nullable<NavigationChange> live_current_space_changed;
        PublishedView view;
    };
    BOOST_DESCRIBE_STRUCT(
        Publication,
        (),
        (read_sequence, view_revision, simulation_step, reset, reset_revision, live_current_space_changed, view)
    )
} // namespace serakki::inline next
