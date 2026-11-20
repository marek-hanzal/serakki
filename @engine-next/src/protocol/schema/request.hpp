// long-file: 369 lines; one owner: every SKB3 request the host sends — the constructor and the command, query and control operations with their exact payloads.
#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/schema/core_config.hpp"
#include "identity/schema/identity.hpp"
#include "wire/type/nullable.hpp"
#include "identity/schema/location.hpp"
#include "presentation/schema/publication.hpp"

#include <array>
#include <boost/describe.hpp>
#include <optional>
#include <variant>
#include <vector>

// Requests as the Game Worker builds them. Operation codes are stable protocol
// numbers; commands are 1-31, queries 64-79 and controls 128-143.
namespace serakki::inline next::request {
    struct Preferences {
        bool simple_mode = false, cheats = false;
    };
    BOOST_DESCRIBE_STRUCT(Preferences, (), (simple_mode, cheats))

    struct NewWorld {
        static constexpr std::string_view variant_key = "kind", variant_tag = "new";
        std::array<std::uint32_t, 4> random{};
    };
    BOOST_DESCRIBE_STRUCT(NewWorld, (), (random))
    struct RestoredWorld {
        static constexpr std::string_view variant_key = "kind", variant_tag = "restore";
        Checkpoint checkpoint;
    };
    BOOST_DESCRIBE_STRUCT(RestoredWorld, (), (checkpoint))

    struct Construct {
        config::CoreConfig config;
        Preferences preferences;
        std::variant<NewWorld, RestoredWorld> initial;
        // `false` leaves committed facts out of command replies, for hosts that only
        // read the publication; absent replies with every fact.
        std::optional<bool> facts;
    };
    BOOST_DESCRIBE_STRUCT(Construct, (), (config, preferences, initial, facts))

    // Origins: the tool, or a Board/Detail view the server admitted.
    struct ToolOrigin {
        static constexpr std::string_view variant_key = "kind", variant_tag = "tool";
    };
    BOOST_DESCRIBE_STRUCT(ToolOrigin, (), ())
    struct BoardOrigin {
        static constexpr std::string_view variant_key = "kind", variant_tag = "board";
        std::uint64_t board_epoch = 0;
    };
    BOOST_DESCRIBE_STRUCT(BoardOrigin, (), (board_epoch))
    struct DetailOrigin {
        static constexpr std::string_view variant_key = "kind", variant_tag = "detail";
        std::uint64_t watch_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(DetailOrigin, (), (watch_id))
    using Origin = std::variant<ToolOrigin, BoardOrigin, DetailOrigin>;
    using ViewOrigin = std::variant<BoardOrigin, DetailOrigin>;

    // An Item as the player saw it on a Board.
    struct BoardItem {
        static constexpr std::string_view variant_when = "v.revision === undefined";
        Identity item_id = 0;
        Uid item_uid = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(BoardItem, (), (item_id, item_uid, location))
    struct ExactItem {
        static constexpr std::string_view variant_when = "v.revision !== undefined";
        Identity item_id = 0, revision = 0;
    };
    BOOST_DESCRIBE_STRUCT(ExactItem, (), (item_id, revision))
    struct OwnerIdentity {
        Uid item_uid = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(OwnerIdentity, (), (item_uid, location))

    struct Occupant {
        Identity item_id = 0;
        Uid item_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(Occupant, (), (item_id, item_uid))
    struct ExactOccupant {
        Identity item_id = 0, revision = 0;
    };
    BOOST_DESCRIBE_STRUCT(ExactOccupant, (), (item_id, revision))
    struct SlotTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "slot";
        Location location;
        Nullable<Occupant> occupant;
    };
    BOOST_DESCRIBE_STRUCT(SlotTarget, (), (location, occupant))
    struct ExactSlotTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "slot";
        Location location;
        Nullable<ExactOccupant> occupant;
    };
    BOOST_DESCRIBE_STRUCT(ExactSlotTarget, (), (location, occupant))

    // Commands.
    struct SessionPreferences {
        static constexpr std::uint32_t op = 1;
        bool simple_mode = false, cheats = false;
    };
    BOOST_DESCRIBE_STRUCT(SessionPreferences, (), (simple_mode, cheats))
    struct AcknowledgeEntry {
        static constexpr std::uint32_t op = 2;
    };
    BOOST_DESCRIBE_STRUCT(AcknowledgeEntry, (), ())
    struct SetSpeedUp {
        static constexpr std::uint32_t op = 3;
        bool enabled = false;
    };
    BOOST_DESCRIBE_STRUCT(SetSpeedUp, (), (enabled))
    struct SetWorldTime {
        static constexpr std::uint32_t op = 4;
        double time = 0;
    };
    BOOST_DESCRIBE_STRUCT(SetWorldTime, (), (time))
    struct StartGame {
        static constexpr std::uint32_t op = 5;
    };
    BOOST_DESCRIBE_STRUCT(StartGame, (), ())
    struct SpawnItem {
        static constexpr std::uint32_t op = 6;
        Uid item_uid = 0;
        std::optional<Nullable<Location>> origin;
    };
    BOOST_DESCRIBE_STRUCT(SpawnItem, (), (item_uid, origin))
    struct ShowSpace {
        static constexpr std::uint32_t op = 10;
        Identity space = 0;
    };
    BOOST_DESCRIBE_STRUCT(ShowSpace, (), (space))
    struct RelocateItem {
        static constexpr std::uint32_t op = 11;
        Identity item_id = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(RelocateItem, (), (item_id, location))
    struct ResetSpace {
        static constexpr std::uint32_t op = 12;
        Identity space = 0;
        Uid space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ResetSpace, (), (space, space_uid))
    struct ToolProductionStart {
        static constexpr std::uint32_t op = 13;
        ToolOrigin origin;
        Identity owner_item_id = 0;
        Uid production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ToolProductionStart, (), (origin, owner_item_id, production_uid))
    struct ToolProductionCancel {
        static constexpr std::uint32_t op = 15;
        ToolOrigin origin;
        Identity owner_item_id = 0, job_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(ToolProductionCancel, (), (origin, owner_item_id, job_id))
    struct AdvanceSimulation {
        static constexpr std::uint32_t op = 16;
        std::uint32_t steps = 0;
    };
    BOOST_DESCRIBE_STRUCT(AdvanceSimulation, (), (steps))
    struct ActivateItem {
        static constexpr std::uint32_t op = 19;
        Origin origin;
        BoardItem item;
    };
    BOOST_DESCRIBE_STRUCT(ActivateItem, (), (origin, item))
    struct ProductionStart {
        static constexpr std::uint32_t op = 20;
        ViewOrigin origin;
        Identity owner_item_id = 0;
        OwnerIdentity owner_identity;
        Uid production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ProductionStart, (), (origin, owner_item_id, owner_identity, production_uid))
    struct ProductionCancel {
        static constexpr std::uint32_t op = 21;
        ViewOrigin origin;
        Identity owner_item_id = 0;
        OwnerIdentity owner_identity;
        Identity job_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(ProductionCancel, (), (origin, owner_item_id, owner_identity, job_id))
    struct RemoveItem {
        static constexpr std::uint32_t op = 22;
        Origin origin;
        std::variant<ExactItem, BoardItem> item;
    };
    BOOST_DESCRIBE_STRUCT(RemoveItem, (), (origin, item))
    struct InteractionStart {
        static constexpr std::uint32_t op = 23;
        std::uint64_t interaction_id = 0;
        Origin origin;
        BoardItem source;
    };
    BOOST_DESCRIBE_STRUCT(InteractionStart, (), (interaction_id, origin, source))
    struct InteractionCancel {
        static constexpr std::uint32_t op = 24;
        std::uint64_t interaction_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(InteractionCancel, (), (interaction_id))

    struct ActiveExecution {
        static constexpr std::string_view variant_key = "kind", variant_tag = "active";
        std::uint64_t interaction_id = 0;
        SlotTarget target;
    };
    BOOST_DESCRIBE_STRUCT(ActiveExecution, (), (interaction_id, target))
    struct SemanticExecution {
        static constexpr std::string_view variant_key = "kind", variant_tag = "semantic";
        Origin origin;
        BoardItem source;
        SlotTarget target;
    };
    BOOST_DESCRIBE_STRUCT(SemanticExecution, (), (origin, source, target))
    struct ExactSource {
        Identity item_id = 0, revision = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(ExactSource, (), (item_id, revision, location))
    struct ExactExecution {
        static constexpr std::string_view variant_key = "kind", variant_tag = "exact";
        std::optional<Identity> item_hold_id;
        ExactSource source;
        ExactSlotTarget target;
    };
    BOOST_DESCRIBE_STRUCT(ExactExecution, (), (item_hold_id, source, target))
    struct InteractionExecute : std::variant<ActiveExecution, SemanticExecution, ExactExecution> {
        static constexpr std::uint32_t op = 25;
        using variant_type = std::variant<ActiveExecution, SemanticExecution, ExactExecution>;
        using variant_type::variant_type;
    };

    using Command = std::variant<
        SessionPreferences,
        AcknowledgeEntry,
        SetSpeedUp,
        SetWorldTime,
        StartGame,
        SpawnItem,
        ShowSpace,
        RelocateItem,
        ResetSpace,
        ToolProductionStart,
        ToolProductionCancel,
        AdvanceSimulation,
        ActivateItem,
        ProductionStart,
        ProductionCancel,
        RemoveItem,
        InteractionStart,
        InteractionCancel,
        InteractionExecute>;

    // Queries.
    struct SaveCheckpoint {
        static constexpr std::uint32_t op = 64;
    };
    BOOST_DESCRIBE_STRUCT(SaveCheckpoint, (), ())
    struct ReadContext {
        static constexpr std::uint32_t op = 65;
    };
    BOOST_DESCRIBE_STRUCT(ReadContext, (), ())
    struct ReadPublication {
        static constexpr std::uint32_t op = 66;
        Nullable<PreviousBoard> previous_board;
    };
    BOOST_DESCRIBE_STRUCT(ReadPublication, (), (previous_board))
    struct ReadBoard {
        static constexpr std::uint32_t op = 67;
        std::optional<Identity> space;
    };
    BOOST_DESCRIBE_STRUCT(ReadBoard, (), (space))
    struct ReadInstances {
        static constexpr std::uint32_t op = 68;
        std::optional<std::vector<Identity>> item_ids;
        std::optional<Uid> item_uid;
        std::optional<std::vector<Uid>> item_uids;
        std::optional<Identity> space;
    };
    BOOST_DESCRIBE_STRUCT(ReadInstances, (), (item_ids, item_uid, item_uids, space))
    struct ReadProductionStatus {
        static constexpr std::uint32_t op = 69;
        Identity owner_item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(ReadProductionStatus, (), (owner_item_id))
    struct ReadBoardText {
        static constexpr std::uint32_t op = 70;
        std::optional<Identity> space;
    };
    BOOST_DESCRIBE_STRUCT(ReadBoardText, (), (space))
    struct WorldFocus {
        static constexpr std::string_view variant_key = "kind", variant_tag = "world";
    };
    BOOST_DESCRIBE_STRUCT(WorldFocus, (), ())
    struct ItemFocus {
        static constexpr std::string_view variant_key = "kind", variant_tag = "item";
        Identity item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(ItemFocus, (), (item_id))
    struct InspectState {
        static constexpr std::uint32_t op = 71;
        std::variant<WorldFocus, ItemFocus> focus;
    };
    BOOST_DESCRIBE_STRUCT(InspectState, (), (focus))
    struct ValidateCheckpoint {
        static constexpr std::uint32_t op = 72;
        Checkpoint checkpoint;
    };
    BOOST_DESCRIBE_STRUCT(ValidateCheckpoint, (), (checkpoint))

    using Query = std::variant<
        SaveCheckpoint,
        ReadContext,
        ReadPublication,
        ReadBoard,
        ReadInstances,
        ReadProductionStatus,
        ReadBoardText,
        InspectState,
        ValidateCheckpoint>;

    // Controls.
    struct InstanceTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "instance";
        Identity item_id = 0;
    };
    BOOST_DESCRIBE_STRUCT(InstanceTarget, (), (item_id))
    struct DetailWatch {
        std::uint64_t watch_id = 0;
        InstanceTarget target;
    };
    BOOST_DESCRIBE_STRUCT(DetailWatch, (), (watch_id, target))
    struct SetView {
        static constexpr std::uint32_t op = 128;
        std::uint64_t view_revision = 0;
        Nullable<std::uint64_t> board_observation_revision;
        Nullable<DetailWatch> detail;
    };
    BOOST_DESCRIBE_STRUCT(SetView, (), (view_revision, board_observation_revision, detail))
    struct TargetInteraction {
        static constexpr std::uint32_t op = 129;
        std::uint64_t interaction_id = 0, target_revision = 0;
        Nullable<SlotTarget> target;
    };
    BOOST_DESCRIBE_STRUCT(TargetInteraction, (), (interaction_id, target_revision, target))
    struct ConsumePublication {
        static constexpr std::uint32_t op = 130;
        std::uint64_t through_sequence = 0, view_revision = 0, reset_revision = 0;
        Nullable<std::uint64_t> navigation_sequence;
    };
    BOOST_DESCRIBE_STRUCT(ConsumePublication, (), (through_sequence, view_revision, reset_revision, navigation_sequence))
    struct ResetPublication {
        static constexpr std::uint32_t op = 131;
    };
    BOOST_DESCRIBE_STRUCT(ResetPublication, (), ())

    using Control = std::variant<SetView, TargetInteraction, ConsumePublication, ResetPublication>;
} // namespace serakki::inline next::request
