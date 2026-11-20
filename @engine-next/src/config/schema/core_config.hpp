// long-file: 612 lines; one owner: the authored core configuration that config compilation lowers, mirrored member by member from `CoreGameConfig` in TypeScript.
#pragma once

#include "identity/schema/identity.hpp"
#include "wire/fn/typescript.hpp"
#include "wire/type/keyed.hpp"

#include <array>
#include <boost/describe.hpp>
#include <cstdint>
#include <optional>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

// The numeric gameplay configuration exactly as `readCoreGameConfigFn` produces
// it. Numbers keep their authored meaning: UIDs are u32, times in milliseconds
// are u64, game time, counter values and chances are reals config compilation admits.
// Admission rules (ranges, uniqueness, references) belong to config lowering,
// never to this layout.
namespace serakki::inline next::config {
    using Ms = std::uint64_t;

    template <class T> using Pairs = std::array<std::pair<std::string_view, std::string_view>, T::size>;
    using Rename = std::array<std::pair<std::string_view, std::string_view>, 1>;

    enum class Distance : std::uint8_t { any, self, close, near_close, near, far };
    BOOST_DESCRIBE_ENUM(Distance, any, self, close, near_close, near, far)
    enum class ConditionDistance : std::uint8_t { any, self, close, near_close, near, far, spaces };
    BOOST_DESCRIBE_ENUM(ConditionDistance, any, self, close, near_close, near, far, spaces)
    enum class ItemUi : std::uint8_t { detail, action, production };
    BOOST_DESCRIBE_ENUM(ItemUi, detail, action, production)
    enum class ItemTrigger : std::uint8_t { open, action };
    BOOST_DESCRIBE_ENUM(ItemTrigger, open, action)
    enum class Logic : std::uint8_t { and_, or_ };
    BOOST_DESCRIBE_ENUM(Logic, and_, or_)
    enum class LineUi : std::uint8_t { default_, simple };
    BOOST_DESCRIBE_ENUM(LineUi, default_, simple)
    enum class Placement : std::uint8_t { drop, random };
    BOOST_DESCRIBE_ENUM(Placement, drop, random)
    enum class InventoryOwner : std::uint8_t { self, interaction_target };
    BOOST_DESCRIBE_ENUM(InventoryOwner, self, interaction_target)
    enum class InteractionSide : std::uint8_t { apply, receive };
    BOOST_DESCRIBE_ENUM(InteractionSide, apply, receive)
} // namespace serakki::inline next::config

namespace serakki::inline next {
    template <> inline constexpr bool text_enum<config::Distance> = true;
    template <> inline constexpr bool text_enum<config::ConditionDistance> = true;
    template <> inline constexpr bool text_enum<config::ItemUi> = true;
    template <> inline constexpr bool text_enum<config::ItemTrigger> = true;
    template <> inline constexpr bool text_enum<config::Logic> = true;
    template <> inline constexpr bool text_enum<config::LineUi> = true;
    template <> inline constexpr bool text_enum<config::Placement> = true;
    template <> inline constexpr bool text_enum<config::InventoryOwner> = true;
    template <> inline constexpr bool text_enum<config::InteractionSide> = true;
} // namespace serakki::inline next

namespace serakki::inline next::config {
    struct UidRef {
        Uid uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(UidRef, (), (uid))

    struct Start {
        double time = 0;
        Uid current_space_uid = 0;
        std::vector<Uid> initial_space_uids;
    };
    BOOST_DESCRIBE_STRUCT(Start, (), (time, current_space_uid, initial_space_uids))

    struct Cell {
        std::uint32_t x = 0, y = 0;
    };
    BOOST_DESCRIBE_STRUCT(Cell, (), (x, y))

    struct BoardCell {
        std::uint32_t x = 0, y = 0;
        Uid item_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(BoardCell, (), (x, y, item_uid))

    struct Space {
        Uid uid = 0;
        std::uint32_t width = 0, height = 0;
        std::vector<Cell> mask;
        std::vector<BoardCell> board;
        Uid atmosphere_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(Space, (), (uid, width, height, mask, board, atmosphere_uid))

    struct Phase {
        Uid uid = 0;
        double time = 0;
    };
    BOOST_DESCRIBE_STRUCT(Phase, (), (uid, time))

    struct Lighting {
        std::vector<Phase> phases;
    };
    BOOST_DESCRIBE_STRUCT(Lighting, (), (phases))

    struct Atmosphere {
        Uid uid = 0;
        Lighting lighting;
    };
    BOOST_DESCRIBE_STRUCT(Atmosphere, (), (uid, lighting))

    struct Playlist {};
    BOOST_DESCRIBE_STRUCT(Playlist, (), ())

    struct Music {
        std::optional<Uid> default_playlist_uid;
        Keyed<Uid, Playlist> playlists;
    };
    BOOST_DESCRIBE_STRUCT(Music, (), (default_playlist_uid, playlists))

    // Selectors and queries.
    struct ItemSelector {
        static constexpr std::string_view variant_key = "type", variant_tag = "item";
        Uid item_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ItemSelector, (), (item_uid))
    struct AnySelector {
        static constexpr std::string_view variant_key = "type", variant_tag = "any";
    };
    BOOST_DESCRIBE_STRUCT(AnySelector, (), ())
    struct GroupSelector {
        static constexpr std::string_view variant_key = "type", variant_tag = "group";
        Uid group_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(GroupSelector, (), (group_uid))
    using Selector = std::variant<ItemSelector, AnySelector, GroupSelector>;

    struct Query {
        Selector selector;
        Distance distance = Distance::any;
    };
    BOOST_DESCRIBE_STRUCT(Query, (), (selector, distance))
    struct ConditionQuery {
        Selector selector;
        ConditionDistance distance = ConditionDistance::any;
    };
    BOOST_DESCRIBE_STRUCT(ConditionQuery, (), (selector, distance))

    // Conditions: rules carry their shared `not` and `hasHint` last.
    inline constexpr Rename negated_key{{{"negated", "not"}}};

    struct HasCounterRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "has-counter";
        static constexpr auto js_keys = negated_key;
        Uid counter_uid = 0;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(HasCounterRule, (), (counter_uid, negated, has_hint))
    struct InSpaceRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "in-space";
        static constexpr auto js_keys = negated_key;
        Uid space_uid = 0;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(InSpaceRule, (), (space_uid, negated, has_hint))

    struct EmptyCell {
        static constexpr std::string_view variant_literal = "empty";
    };
    BOOST_DESCRIBE_STRUCT(EmptyCell, (), ())
    using PatternExpectation = std::variant<ItemSelector, AnySelector, GroupSelector, EmptyCell>;
    struct PatternCell {
        std::int32_t dx = 0, dy = 0;
        PatternExpectation expect;
    };
    BOOST_DESCRIBE_STRUCT(PatternCell, (), (dx, dy, expect))
    struct PatternRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "pattern";
        static constexpr auto js_keys = negated_key;
        std::vector<PatternCell> cells;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(PatternRule, (), (cells, negated, has_hint))
    struct CounterRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "counter";
        static constexpr auto js_keys = negated_key;
        std::optional<double> min, max;
        Uid counter_uid = 0;
        bool min_inclusive = true, max_inclusive = true, negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(CounterRule, (), (min, max, counter_uid, min_inclusive, max_inclusive, negated, has_hint))
    struct RangeRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "range";
        static constexpr auto js_keys = negated_key;
        ConditionQuery query;
        std::optional<std::uint64_t> min, max;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(RangeRule, (), (query, min, max, negated, has_hint))
    struct OriginSpace {
        static constexpr std::string_view variant_key = "type", variant_tag = "origin";
    };
    BOOST_DESCRIBE_STRUCT(OriginSpace, (), ())
    struct NamedSpace {
        static constexpr std::string_view variant_key = "type", variant_tag = "space";
        Uid space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(NamedSpace, (), (space_uid))
    struct AtmospherePhaseRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "atmosphere-phase";
        static constexpr auto js_keys = negated_key;
        std::variant<OriginSpace, NamedSpace> space;
        Uid atmosphere_uid = 0;
        std::optional<Uid> phase_uid;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(AtmospherePhaseRule, (), (space, atmosphere_uid, phase_uid, negated, has_hint))
    struct TimeRule {
        static constexpr std::string_view variant_key = "type", variant_tag = "time";
        static constexpr auto js_keys = negated_key;
        double min = 0, max = 0;
        bool negated = false, has_hint = false;
    };
    BOOST_DESCRIBE_STRUCT(TimeRule, (), (min, max, negated, has_hint))

    struct ConditionGroup;
    struct ConditionNode;
    struct ConditionGroup {
        static constexpr std::string_view variant_key = "type", variant_tag = "group";
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 2> js_keys{
            {{"logic", "operator"}, {"negated", "not"}}
        };
        Uid uid = 0;
        Logic logic = Logic::and_;
        std::optional<bool> negated;
        std::vector<ConditionNode> children;
    };
    BOOST_DESCRIBE_STRUCT(ConditionGroup, (), (uid, logic, negated, children))
    struct ConditionNode
        : std::variant<HasCounterRule, InSpaceRule, PatternRule, CounterRule, RangeRule, AtmospherePhaseRule, TimeRule, ConditionGroup> {
        using variant_type = std::variant<
            HasCounterRule,
            InSpaceRule,
            PatternRule,
            CounterRule,
            RangeRule,
            AtmospherePhaseRule,
            TimeRule,
            ConditionGroup>;
        using variant_type::variant_type;
    };

    struct Condition {
        Uid uid = 0;
        ConditionNode root;
    };
    BOOST_DESCRIBE_STRUCT(Condition, (), (uid, root))

    // Outcomes. `available` names an Item-local Condition everywhere.
    struct CounterOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "counter";
        std::optional<Uid> available;
        Uid counter_uid = 0;
        double delta = 0;
    };
    BOOST_DESCRIBE_STRUCT(CounterOutcome, (), (available, counter_uid, delta))
    struct CounterTransferOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "counter-transfer";
        Uid counter_uid = 0;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(CounterTransferOutcome, (), (counter_uid, available))
    struct SelfTarget {
        static constexpr std::string_view variant_key = "type", variant_tag = "self";
    };
    BOOST_DESCRIBE_STRUCT(SelfTarget, (), ())
    struct QueryTarget {
        static constexpr std::string_view variant_key = "type", variant_tag = "query";
        Uid item_uid = 0;
        Distance distance = Distance::any;
    };
    BOOST_DESCRIBE_STRUCT(QueryTarget, (), (item_uid, distance))
    struct OrderOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "order";
        std::optional<Uid> available;
        std::variant<SelfTarget, QueryTarget> target;
        Uid production_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(OrderOutcome, (), (available, target, production_uid))

    struct PreviousDestination {
        static constexpr std::string_view variant_literal = "previous";
    };
    BOOST_DESCRIBE_STRUCT(PreviousDestination, (), ())
    struct SpaceDestination {
        static constexpr std::string_view variant_key = "type", variant_tag = "space";
        Uid space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(SpaceDestination, (), (space_uid))
    struct InventoryDestination {
        static constexpr std::string_view variant_key = "type", variant_tag = "inventory";
        Uid space_uid = 0;
        InventoryOwner owner = InventoryOwner::self;
    };
    BOOST_DESCRIBE_STRUCT(InventoryDestination, (), (space_uid, owner))
    struct ParentDestination {
        static constexpr std::string_view variant_key = "type", variant_tag = "parent";
    };
    BOOST_DESCRIBE_STRUCT(ParentDestination, (), ())
    // Self drops admit only the interaction target's inventory; config compilation enforces it.
    using DropDestination = std::variant<PreviousDestination, SpaceDestination, InventoryDestination, ParentDestination>;

    struct Quantity {
        std::uint64_t min = 1, max = 1;
    };
    BOOST_DESCRIBE_STRUCT(Quantity, (), (min, max))
    struct PositionTarget {
        Uid space_uid = 0;
        std::uint32_t x = 0, y = 0;
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"type", "position"}}
        };
    };
    BOOST_DESCRIBE_STRUCT(PositionTarget, (), (space_uid, x, y))

    struct ItemSpawnOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "item";
        static constexpr std::string_view variant_when = "v.subject === \"item\" && v.target === undefined";
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"subject", "item"}}
        };
        std::optional<Uid> available;
        Placement placement = Placement::drop;
        std::optional<DropDestination> destination;
        Uid item_uid = 0;
        Quantity quantity;
    };
    BOOST_DESCRIBE_STRUCT(ItemSpawnOutcome, (), (available, placement, destination, item_uid, quantity))
    struct ItemPositionOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "item";
        static constexpr std::string_view variant_when = "v.subject === \"item\"";
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"subject", "item"}}
        };
        std::optional<Uid> available;
        Placement placement = Placement::drop;
        Uid item_uid = 0;
        Quantity quantity;
        PositionTarget target;
    };
    BOOST_DESCRIBE_STRUCT(ItemPositionOutcome, (), (available, placement, item_uid, quantity, target))
    struct ItemSelfOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "item";
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"subject", "self"}}
        };
        std::optional<Uid> available;
        Placement placement = Placement::drop;
        std::optional<DropDestination> destination;
    };
    BOOST_DESCRIBE_STRUCT(ItemSelfOutcome, (), (available, placement, destination))
    struct MoveOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "move";
        std::optional<Uid> available;
        std::optional<Selector> target;
    };
    BOOST_DESCRIBE_STRUCT(MoveOutcome, (), (available, target))
    struct SpaceInventoryDestination {
        static constexpr std::string_view variant_key = "type", variant_tag = "inventory";
        Uid space_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(SpaceInventoryDestination, (), (space_uid))
    struct SpaceOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "space";
        std::optional<Uid> available;
        std::variant<SpaceDestination, PreviousDestination, SpaceInventoryDestination> space;
    };
    BOOST_DESCRIBE_STRUCT(SpaceOutcome, (), (available, space))
    struct SpaceResetOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "space-reset";
        std::optional<Uid> available;
        Uid space_uid = 0;
        std::optional<Uid> target_space_uid;
    };
    BOOST_DESCRIBE_STRUCT(SpaceResetOutcome, (), (available, space_uid, target_space_uid))
    struct PlaylistOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "playlist";
        std::optional<Uid> available;
        Uid playlist_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(PlaylistOutcome, (), (available, playlist_uid))
    struct AtmosphereOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "atmosphere";
        std::optional<Uid> available;
        Uid atmosphere_uid = 0;
        double duration = 0;
    };
    BOOST_DESCRIBE_STRUCT(AtmosphereOutcome, (), (available, atmosphere_uid, duration))
    struct TimeOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "time";
        std::optional<Uid> available;
        double time = 0;
    };
    BOOST_DESCRIBE_STRUCT(TimeOutcome, (), (available, time))
    struct RemoveOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "remove";
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(RemoveOutcome, (), (available))
    struct ReplaceOutcome {
        static constexpr std::string_view variant_key = "type", variant_tag = "replace";
        std::optional<Uid> available;
        Uid item_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ReplaceOutcome, (), (available, item_uid))

    // Interaction branches admit every Outcome except Move.
    using InteractionOutcome = std::variant<
        CounterOutcome,
        CounterTransferOutcome,
        OrderOutcome,
        ItemSpawnOutcome,
        ItemPositionOutcome,
        ItemSelfOutcome,
        SpaceOutcome,
        SpaceResetOutcome,
        PlaylistOutcome,
        AtmosphereOutcome,
        TimeOutcome,
        RemoveOutcome,
        ReplaceOutcome>;
    using Outcome = std::variant<
        CounterOutcome,
        CounterTransferOutcome,
        OrderOutcome,
        ItemSpawnOutcome,
        ItemPositionOutcome,
        ItemSelfOutcome,
        MoveOutcome,
        SpaceOutcome,
        SpaceResetOutcome,
        PlaylistOutcome,
        AtmosphereOutcome,
        TimeOutcome,
        RemoveOutcome,
        ReplaceOutcome>;

    // Plans: a sequence, independent rolls, or one weighted set of either. The
    // effect type is `Outcome` for Lines and intervals and `InteractionOutcome`
    // for interaction branches.
    template <class Effect> struct Roll {
        double chance = 1;
        std::vector<Effect> outcome;
        BOOST_DESCRIBE_CLASS(Roll, (), (chance, outcome), (), ())
    };
    template <class Effect> struct SequenceChoice {
        static constexpr std::string_view variant_key = "type", variant_tag = "sequence";
        std::vector<Effect> outcome;
        std::optional<Uid> available;
        std::uint64_t weight = 1;
        BOOST_DESCRIBE_CLASS(SequenceChoice, (), (outcome, available, weight), (), ())
    };
    template <class Effect> struct RollChoice {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll";
        std::vector<Roll<Effect>> roll;
        std::optional<Uid> available;
        std::uint64_t weight = 1;
        BOOST_DESCRIBE_CLASS(RollChoice, (), (roll, available, weight), (), ())
    };
    template <class Effect> using Choice = std::variant<SequenceChoice<Effect>, RollChoice<Effect>>;

    template <class Effect> struct SequencePlan {
        static constexpr std::string_view variant_key = "type", variant_tag = "sequence";
        std::vector<Effect> outcome;
        BOOST_DESCRIBE_CLASS(SequencePlan, (), (outcome), (), ())
    };
    template <class Effect> struct RollPlan {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll";
        std::vector<Roll<Effect>> roll;
        BOOST_DESCRIBE_CLASS(RollPlan, (), (roll), (), ())
    };
    template <class Effect> struct RollSetPlan {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll-set";
        std::vector<Choice<Effect>> sets;
        BOOST_DESCRIBE_CLASS(RollSetPlan, (), (sets), (), ())
    };
    using OutcomePlan = std::variant<SequencePlan<Outcome>, RollPlan<Outcome>, RollSetPlan<Outcome>>;

    // Interval: a plan whose header keys follow the plan's own keys.
    struct IntervalSequence {
        static constexpr std::string_view variant_key = "type", variant_tag = "sequence";
        std::vector<Outcome> outcome;
        Uid uid = 0;
        Ms interval_ms = 0;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(IntervalSequence, (), (outcome, uid, interval_ms, available))
    struct IntervalRoll {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll";
        std::vector<Roll<Outcome>> roll;
        Uid uid = 0;
        Ms interval_ms = 0;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(IntervalRoll, (), (roll, uid, interval_ms, available))
    struct IntervalRollSet {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll-set";
        std::vector<Choice<Outcome>> sets;
        Uid uid = 0;
        Ms interval_ms = 0;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(IntervalRollSet, (), (sets, uid, interval_ms, available))
    using Interval = std::variant<IntervalSequence, IntervalRoll, IntervalRollSet>;

    // Interaction branch: a plan of interaction outcomes gated as a whole.
    struct BranchSequence {
        static constexpr std::string_view variant_key = "type", variant_tag = "sequence";
        std::vector<InteractionOutcome> outcome;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(BranchSequence, (), (outcome, available))
    struct BranchRoll {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll";
        std::vector<Roll<InteractionOutcome>> roll;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(BranchRoll, (), (roll, available))
    struct BranchRollSet {
        static constexpr std::string_view variant_key = "type", variant_tag = "roll-set";
        std::vector<Choice<InteractionOutcome>> sets;
        std::optional<Uid> available;
    };
    BOOST_DESCRIBE_STRUCT(BranchRollSet, (), (sets, available))
    using Branch = std::variant<BranchSequence, BranchRoll, BranchRollSet>;

    struct Interaction {
        Uid uid = 0;
        std::optional<Branch> dragged, receiver;
        InteractionSide on = InteractionSide::apply;
        Selector selector;
    };
    BOOST_DESCRIBE_STRUCT(Interaction, (), (uid, dragged, receiver, on, selector))

    struct Material {
        static constexpr std::array<std::pair<std::string_view, std::string_view>, 1> variant_fields{
            {{"type", "materials"}}
        };
        Query query;
        std::uint64_t quantity = 1;
    };
    BOOST_DESCRIBE_STRUCT(Material, (), (query, quantity))

    struct ProductionLine {
        Uid uid = 0;
        std::vector<Material> input;
        OutcomePlan outcome;
        std::optional<Uid> available, run_while;
        Ms runtime_ms = 0;
        LineUi ui = LineUi::default_;
        std::optional<Uid> visible;
    };
    BOOST_DESCRIBE_STRUCT(ProductionLine, (), (uid, input, outcome, available, run_while, runtime_ms, ui, visible))

    struct Production {
        std::vector<ProductionLine> lines;
    };
    BOOST_DESCRIBE_STRUCT(Production, (), (lines))

    struct ArtworkAlternative {
        Uid condition_uid = 0, material_uid = 0;
    };
    BOOST_DESCRIBE_STRUCT(ArtworkAlternative, (), (condition_uid, material_uid))
    struct Artwork {
        Uid material_uid = 0;
        std::optional<std::vector<ArtworkAlternative>> alternatives;
    };
    BOOST_DESCRIBE_STRUCT(Artwork, (), (material_uid, alternatives))

    struct InitialCounter {
        std::optional<double> min, max;
        Uid uid = 0;
        double initial = 0;
    };
    BOOST_DESCRIBE_STRUCT(InitialCounter, (), (min, max, uid, initial))

    struct Item {
        Uid uid = 0;
        ItemUi ui = ItemUi::detail;
        ItemTrigger trigger = ItemTrigger::open;
        Artwork artwork;
        std::optional<std::vector<Uid>> groups;
        std::optional<std::vector<InitialCounter>> counters;
        std::vector<Condition> conditions;
        std::optional<Production> production;
        std::optional<std::vector<Interval>> interval;
        std::optional<std::vector<Interaction>> interactions;
    };
    BOOST_DESCRIBE_STRUCT(
        Item,
        (),
        (uid, ui, trigger, artwork, groups, counters, conditions, production, interval, interactions)
    )

    struct CoreConfig {
        std::vector<UidRef> counters, groups;
        Start start;
        Keyed<Uid, Item> items;
        std::vector<Space> spaces;
        std::vector<Atmosphere> atmospheres;
        std::optional<Music> music;
    };
    BOOST_DESCRIBE_STRUCT(CoreConfig, (), (counters, groups, start, items, spaces, atmospheres, music))
} // namespace serakki::inline next::config
