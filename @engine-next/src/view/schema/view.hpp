// long-file: 291 lines; one owner: the reply shapes of the view projections — Board, Detail with its Lines, production status and the Studio reads — which the protocol encodes as one view contract.
#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "identity/schema/location.hpp"
#include "wire/fn/typescript.hpp"
#include "wire/type/nullable.hpp"

#include <boost/describe.hpp>
#include <cstdint>
#include <optional>
#include <variant>
#include <vector>

// The reply shapes of the view projections: Boards, Details with their Lines,
// production status and the Studio reads. Shapes follow the Game's view contract.
namespace serakki::inline next {
    struct NavigationRebuilt {
        static constexpr std::string_view variant_key = "reason", variant_tag = "rebuilt";
        std::uint64_t sequence = 0;
        Uid destination_space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(NavigationRebuilt, (), (sequence, destination_space_uid))
    struct NavigationDestroyed {
        static constexpr std::string_view variant_key = "reason", variant_tag = "destroyed";
        std::uint64_t sequence = 0;
        Uid destroyed_space_uid = 0, destination_space_uid = 0;
        bool home = false;
    };
    BOOST_DESCRIBE_STRUCT(NavigationDestroyed, (), (sequence, destroyed_space_uid, destination_space_uid, home))
    using NavigationNotice = std::variant<NavigationRebuilt, NavigationDestroyed>;

    // One Board actor, read as `[id, itemUid, x, y, materialUid, running, shortcut, progress?]`.
    struct Actor {
        static constexpr bool js_tuple = true;
        Identity id = 0;
        Uid item_uid = 0;
        std::uint32_t x = 0, y = 0;
        Uid material_uid = 0;
        bool running = false, shortcut = false;
        std::optional<double> progress;
    };
    BOOST_DESCRIBE_STRUCT(Actor, (), (id, item_uid, x, y, material_uid, running, shortcut, progress))

    struct TransitionView {
        double progress = 0;
        Uid from_atmosphere_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(TransitionView, (), (progress, from_atmosphere_uid))
    struct Environment {
        Nullable<Uid> atmosphere_uid;
        std::optional<TransitionView> transition;
    };
    BOOST_DESCRIBE_STRUCT(Environment, (), (atmosphere_uid, transition))

    struct Board {
        std::uint64_t board_epoch = 0;
        Identity space = 0;
        Uid space_uid = 0;
        Nullable<NavigationNotice> navigation_notice;
        std::vector<Actor> actors;
        Environment environment;
    };
    BOOST_DESCRIBE_STRUCT(Board, (), (board_epoch, space, space_uid, navigation_notice, actors, environment))

    // The rule a failing gate reports; blockers also name their type.
    struct Witness {
        Uid condition_uid = 0;
        std::optional<Uid> rule_set_uid;
        std::uint64_t rule_index = 0;
        bool has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(Witness, (), (condition_uid, rule_set_uid, rule_index, has_hint))

    enum class WorkStatus : std::uint8_t { idle, running, paused, awaiting_outcome };
    BOOST_DESCRIBE_ENUM(WorkStatus, idle, running, paused, awaiting_outcome)
    template <> inline constexpr bool text_enum<WorkStatus> = true;

    struct LineWork {
        WorkStatus status = WorkStatus::idle;
        std::optional<Identity> job_id;
        std::optional<std::uint64_t> remaining_ms, duration_ms;
    };
    BOOST_DESCRIBE_STRUCT(LineWork, (), (status, job_id, remaining_ms, duration_ms))
    struct LineInput {
        std::uint64_t input_index = 0;
        bool paid = false;
        std::optional<std::uint64_t> available_quantity;
        std::optional<bool> ready;
    };
    BOOST_DESCRIBE_STRUCT(LineInput, (), (input_index, paid, available_quantity, ready))
    struct LineControls {
        bool can_cancel = false;
    };
    BOOST_DESCRIBE_STRUCT(LineControls, (), (can_cancel))
    struct LineView {
        Uid production_uid = 0;
        bool enabled = false;
        std::uint64_t runtime_ms = 0;
        bool material_visual_available = false, play_ready = false;
        LineControls controls;
        LineWork work;
        std::vector<LineInput> inputs;
        std::optional<Witness> blocking_hint;
    };
    BOOST_DESCRIBE_STRUCT(
        LineView,
        (),
        (production_uid, enabled, runtime_ms, material_visual_available, play_ready, controls, work, inputs, blocking_hint)
    )

    struct LiveTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "live";
        Identity item_id = 0;
        Uid item_uid = 0;
        Location location;
    };
    BOOST_DESCRIBE_STRUCT(LiveTarget, (), (item_id, item_uid, location))
    struct RemovedTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "removed";
        Identity item_id = 0;
        Uid item_uid = 0;
        std::uint64_t removed_at_sequence = 0;
    };
    BOOST_DESCRIBE_STRUCT(RemovedTarget, (), (item_id, item_uid, removed_at_sequence))
    struct UnavailableTarget {
        static constexpr std::string_view variant_key = "kind", variant_tag = "unavailable";
    };
    BOOST_DESCRIBE_STRUCT(UnavailableTarget, (), ())
    using DetailTarget = std::variant<LiveTarget, RemovedTarget, UnavailableTarget>;

    struct CounterView {
        Uid uid = 0;
        double value = 0;
        std::optional<double> min, max;
    };
    BOOST_DESCRIBE_STRUCT(CounterView, (), (uid, value, min, max))
    struct ActiveJob {
        Identity job_id = 0;
        std::uint64_t remaining_ms = 0, duration_ms = 0;
    };
    BOOST_DESCRIBE_STRUCT(ActiveJob, (), (job_id, remaining_ms, duration_ms))
    struct Detail {
        std::uint64_t watch_id = 0;
        DetailTarget target;
        Nullable<Uid> material_uid;
        std::vector<CounterView> counters;
        std::optional<ActiveJob> active_job;
        Nullable<LineView> action_line;
        bool can_make = false;
        std::vector<LineView> lines;
    };
    BOOST_DESCRIBE_STRUCT(Detail, (), (watch_id, target, material_uid, counters, active_job, action_line, can_make, lines))


    // Studio reads.
    struct ReadyBoard {
        static constexpr std::string_view variant_key = "kind", variant_tag = "ready";
        Board board;
    };
    BOOST_DESCRIBE_STRUCT(ReadyBoard, (), (board))
    struct MissingBoard {
        static constexpr std::string_view variant_key = "kind", variant_tag = "not-found";
    };
    BOOST_DESCRIBE_STRUCT(MissingBoard, (), ())
    using BoardRead = std::variant<ReadyBoard, MissingBoard>;

    struct Instance {
        Identity item_id = 0, revision = 0;
        Uid item_uid = 0;
        Location location;
        Nullable<Keyed<Uid, ScheduleState>> schedule;
    };
    BOOST_DESCRIBE_STRUCT(Instance, (), (item_id, revision, item_uid, location, schedule))
    struct Instances {
        std::vector<Instance> instances;
        std::vector<Identity> missing_item_ids;
    };
    BOOST_DESCRIBE_STRUCT(Instances, (), (instances, missing_item_ids))

    struct BoardItemText {
        Identity item_id = 0;
        Uid item_uid = 0;
        Position position;
    };
    BOOST_DESCRIBE_STRUCT(BoardItemText, (), (item_id, item_uid, position))
    struct ReadyBoardText {
        static constexpr std::string_view variant_key = "kind", variant_tag = "ready";
        Identity space = 0;
        Uid space_uid = 0;
        bool current = false;
        std::uint32_t width = 0, height = 0;
        std::vector<Position> mask;
        std::vector<BoardItemText> items;
    };
    BOOST_DESCRIBE_STRUCT(ReadyBoardText, (), (space, space_uid, current, width, height, mask, items))
    struct MissingBoardText {
        static constexpr std::string_view variant_key = "kind", variant_tag = "not-found";
        Identity space = 0;
    };
    BOOST_DESCRIBE_STRUCT(MissingBoardText, (), (space))
    using BoardText = std::variant<ReadyBoardText, MissingBoardText>;

    struct AvailabilityBlocker {
        static constexpr std::string_view variant_key = "type", variant_tag = "availability-unmet";
        Uid condition_uid = 0;
        std::optional<Uid> rule_set_uid;
        std::uint64_t rule_index = 0;
        bool has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(AvailabilityBlocker, (), (condition_uid, rule_set_uid, rule_index, has_hint))
    struct OwnerBusyBlocker {
        static constexpr std::string_view variant_key = "type", variant_tag = "owner-busy";
    };
    BOOST_DESCRIBE_STRUCT(OwnerBusyBlocker, (), ())
    struct MissingMaterialBlocker {
        static constexpr std::string_view variant_key = "type", variant_tag = "missing-material";
        std::uint64_t input_index = 0, missing_quantity = 0;
    };
    BOOST_DESCRIBE_STRUCT(MissingMaterialBlocker, (), (input_index, missing_quantity))
    using StartBlocker = std::variant<AvailabilityBlocker, OwnerBusyBlocker, MissingMaterialBlocker>;

    struct JobStatusView {
        Identity job_id = 0;
        Uid production_uid = 0;
        std::uint64_t duration_ms = 0, remaining_ms = 0;
        WorkStatus status = WorkStatus::running;
        bool can_continue = false;
        std::vector<AvailabilityBlocker> blockers;
    };
    BOOST_DESCRIBE_STRUCT(JobStatusView, (), (job_id, production_uid, duration_ms, remaining_ms, status, can_continue, blockers))
    struct StatusInput {
        std::uint64_t input_index = 0;
        bool ready = false;
        std::uint64_t available_quantity = 0, missing_quantity = 0;
    };
    BOOST_DESCRIBE_STRUCT(StatusInput, (), (input_index, ready, available_quantity, missing_quantity))
    struct StartAdmission {
        bool allowed = false;
        std::vector<StartBlocker> blockers;
    };
    BOOST_DESCRIBE_STRUCT(StartAdmission, (), (allowed, blockers))
    struct LineStatus {
        Uid production_uid = 0;
        bool shown = false, enabled = false;
        std::uint64_t runtime_ms = 0;
        bool inputs_ready = false;
        std::vector<StatusInput> inputs;
        std::vector<AvailabilityBlocker> rule_blockers;
        StartAdmission start;
    };
    BOOST_DESCRIBE_STRUCT(LineStatus, (), (production_uid, shown, enabled, runtime_ms, inputs_ready, inputs, rule_blockers, start))
    struct ProductionStatus {
        Identity owner_item_id = 0;
        Uid item_uid = 0;
        Location location;
        std::vector<JobStatusView> jobs;
        std::vector<LineStatus> lines;
    };
    BOOST_DESCRIBE_STRUCT(ProductionStatus, (), (owner_item_id, item_uid, location, jobs, lines))

    struct OwnedInventory {
        Identity owner_item_id = 0;
        Uid space_uid = 0;
        Identity space = 0;
        Uid active_space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(OwnedInventory, (), (owner_item_id, space_uid, space, active_space_uid))
    struct ItemInspection {
        StateItem selected_item;
        std::vector<StateItem> inventory_root_items;
        std::vector<JobState> jobs;
        std::vector<OwnedInventory> owned_inventory_spaces;
    };
    BOOST_DESCRIBE_STRUCT(ItemInspection, (), (selected_item, inventory_root_items, jobs, owned_inventory_spaces))
    struct WorldInspected {
        static constexpr std::string_view variant_key = "kind", variant_tag = "world";
        State value;
    };
    BOOST_DESCRIBE_STRUCT(WorldInspected, (), (value))
    struct ItemInspected {
        static constexpr std::string_view variant_key = "kind", variant_tag = "item";
        ItemInspection value;
    };
    BOOST_DESCRIBE_STRUCT(ItemInspected, (), (value))
    struct MissingInspected {
        static constexpr std::string_view variant_key = "kind", variant_tag = "not-found";
    };
    BOOST_DESCRIBE_STRUCT(MissingInspected, (), ())
    using Inspected = std::variant<WorldInspected, ItemInspected, MissingInspected>;
} // namespace serakki::inline next
