// long-file: 445 lines; immutable compiled Config values shared by compilation and runtime.
#pragma once

#include "grid-position/schema/position.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <variant>
#include <vector>

namespace neon {

struct DefRef {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef;
    [[nodiscard]] constexpr bool found() const noexcept { return idx != kNoDef; }
    friend constexpr bool operator==(DefRef, DefRef) noexcept = default;
};

struct Slice {
    std::uint32_t begin = 0;
    std::uint32_t count = 0;
};

enum class FaultKind : std::uint8_t {
    invalid_data,
    empty_group,
    missing_item,
    missing_group,
    missing_space,
    missing_atmosphere,
    missing_phase,
};

struct DeferredFault {
    std::string message;
    FaultKind kind = FaultKind::invalid_data;
    serakki::uid::Uid ref_uid = 0;
};

template <typename T>
using Compiled = std::expected<T, DeferredFault>;

// --- Selectors & Queries ---

enum class SelectorKind : std::uint8_t { any, item, group };

struct Selector {
    SelectorKind kind = SelectorKind::any;
    DefRef target{};
};

enum class Reach : std::uint8_t {
    board,           // "any"
    self,            // "self" (0)
    adjacent,        // "close" (1)
    adjacent_or_two, // "near-close" (1 or 2)
    two,             // "near" (2)
    away,            // "far" (> 0)
    world,           // "spaces" (all spaces)
};

struct QuerySpec {
    Selector selector{};
    Reach reach = Reach::board;
};

// --- Conditions ---

enum class CondOp : std::uint8_t {
    group_and,
    group_or,
    has_counter,
    counter_range,
    clock_range,
    pop_range,
    pattern,
    in_space,
    atmo_phase,
};

struct PatternCell {
    std::int8_t dx = 0;
    std::int8_t dy = 0;
    bool expect_empty = false;
    Selector selector{};
};

struct HasCounterOp {
    DefRef counter{};
};

struct CounterRangeOp {
    DefRef counter{};
    std::optional<CounterVal> min_v;
    std::optional<CounterVal> max_v;
    bool min_inc = true;
    bool max_inc = true;
};

struct ClockRangeOp {
    Clock from{};
    Clock until{};
};

struct PopRangeOp {
    QuerySpec query{};
    std::optional<std::uint64_t> min_c;
    std::optional<std::uint64_t> max_c;
};

struct PatternOp {
    Slice cells{};
    std::uint16_t occ_req_mask = 0;
    std::uint16_t occ_empty_mask = 0;
    bool occupancy_only = false;
};

struct InSpaceOp {
    DefRef space{};
};

struct AtmoPhaseOp {
    DefRef named_space{}; // uid == 0 means origin space
    DefRef atmosphere{};
    DefRef phase{}; // uid == 0 means any phase
};

using CondOperand = std::variant<
    std::monostate,
    HasCounterOp,
    CounterRangeOp,
    ClockRangeOp,
    PopRangeOp,
    PatternOp,
    InSpaceOp,
    AtmoPhaseOp>;

struct CondInstr {
    CondOp op = CondOp::group_and;
    bool inverted = false;
    bool has_hint = false;
    std::uint32_t operand = kNoDef;
    std::uint32_t end = 0;
    std::uint32_t last_hint = kNoDef;
    serakki::uid::Uid group_uid = 0;
    std::uint32_t rule_index = kNoDef;
};

enum class ProbeKind : std::uint8_t { origin, counter, fault };

struct CondProbe {
    ProbeKind kind = ProbeKind::origin;
    std::uint32_t instr = kNoDef;
    std::uint32_t operand = kNoDef;
    serakki::uid::Uid group_uid = 0;
    std::uint32_t rule_index = kNoDef;
};

struct CounterPrereq {
    DefRef counter{};
    std::uint32_t instr = kNoDef;
};

struct CondProgram {
    serakki::uid::Uid uid = 0;
    DefIdx owner_item = kNoDef;
    Slice code{};
    Slice probes{};
    Slice prereqs{};
    std::uint32_t stack_depth = 0;
    std::uint64_t prereq_mask64 = 0;
    bool prereq_all_under64 = true;
    bool has_fault_probe = false;
};

// --- Outcomes ---

enum class OutcomeForm : std::uint8_t { sequence, rolls, weighted };
enum class PlacementKind : std::uint8_t { drop, random };
enum class DestKind : std::uint8_t { previous, parent, global, inventory };
enum class OwnerRole : std::uint8_t { self, interaction_target };

struct DestSpec {
    DestKind kind = DestKind::global;
    OwnerRole owner = OwnerRole::self;
    Compiled<DefRef> space = DefRef{};
};

struct QuantityRange {
    std::uint64_t min_q = 1;
    std::uint64_t max_q = 1;
};

struct SpawnTarget {
    DefRef space{};
    std::uint64_t x = 0;
    std::uint64_t y = 0;
};

struct OrderTargetSpec {
    bool is_self = false;
    DefRef item{};
    Reach reach = Reach::board;
};

struct CounterEff {
    Compiled<DefRef> counter = DefRef{};
    Compiled<CounterVal> delta = CounterVal{};
};

struct TransferEff {
    Compiled<DefRef> counter = DefRef{};
};

struct ClockEff {
    Compiled<Clock> time = Clock{};
};

struct AtmoEff {
    Compiled<DefRef> atmosphere = DefRef{};
    Compiled<std::uint64_t> duration_ms = 0;
};

struct PlaylistEff {
    Compiled<DefRef> playlist = DefRef{};
};

struct RemoveEff {};

struct ReplaceEff {
    Compiled<DefRef> item = DefRef{};
};

struct SpaceNavEff {
    Compiled<DestSpec> dest = DestSpec{};
};

struct SpaceResetEff {
    Compiled<DefRef> space = DefRef{};
    Compiled<DefRef> target_space = DefRef{};
};

struct ItemEff {
    bool is_self = false;
    Compiled<DefRef> item = DefRef{};
    Compiled<QuantityRange> qty = QuantityRange{};
    Compiled<PlacementKind> placement = PlacementKind::drop;
    Compiled<std::optional<DestSpec>> dest = std::optional<DestSpec>{};
    Compiled<std::optional<SpawnTarget>> target = std::optional<SpawnTarget>{};
};

struct MoveEff {
    Compiled<std::optional<Selector>> target = std::optional<Selector>{};
};

struct OrderEff {
    Compiled<OrderTargetSpec> target = OrderTargetSpec{};
    Compiled<serakki::uid::Uid> recipe_uid = 0;
};

struct InvalidEff {
    DeferredFault fault{};
};

using EffectBody = std::variant<
    InvalidEff,
    CounterEff,
    TransferEff,
    ClockEff,
    AtmoEff,
    PlaylistEff,
    RemoveEff,
    ReplaceEff,
    SpaceNavEff,
    SpaceResetEff,
    ItemEff,
    MoveEff,
    OrderEff>;

struct EffectInstr {
    Compiled<DefRef> available = DefRef{};
    EffectBody body = InvalidEff{};
};

struct ChanceGroup {
    static constexpr std::uint32_t kPercentScale = 100;

    Compiled<std::uint32_t> chance = kPercentScale;
    Compiled<Slice> effects = Slice{};
};

struct ChoiceBranch {
    static constexpr std::uint8_t kMaxWeight = 128;

    Compiled<DefRef> available = DefRef{};
    Compiled<std::uint8_t> weight = std::uint8_t{1};
    Compiled<OutcomeForm> form = OutcomeForm::sequence;
    Compiled<Slice> entries = Slice{};
};

struct OutcomeProgram {
    Compiled<DefRef> available = DefRef{};
    Compiled<OutcomeForm> form = OutcomeForm::sequence;
    Compiled<Slice> choices = Slice{};
    bool fast_direct_counters = false;
};

// --- Recipes, Intervals, Interactions, Items, Spaces, Atmospheres ---

struct MaterialReq {
    QuerySpec query{};
    std::uint64_t quantity = 0;
};

struct RecipeDef {
    serakki::uid::Uid uid = 0;
    DefIdx owner_item = kNoDef;
    std::uint64_t runtime_ms = 0;
    DefRef available{};
    DefRef run_while{};
    DefRef visible{};
    std::vector<MaterialReq> materials;
    std::uint32_t outcome = kNoDef;
    bool simple_ui = false;
};

struct IntervalDef {
    Compiled<serakki::uid::Uid> uid = 0;
    Compiled<std::uint64_t> period_ms = 0;
    std::uint32_t outcome = kNoDef;
    std::uint32_t receipt_slot = kNoDef;
};

enum class ContactOn : std::uint8_t { apply, receive };

struct InteractionHeader {
    serakki::uid::Uid uid = 0;
    ContactOn on = ContactOn::apply;
    Selector selector{};
};

struct InteractionDef {
    Compiled<InteractionHeader> header = InteractionHeader{};
    std::optional<std::uint32_t> dragged;
    std::optional<std::uint32_t> receiver;
};

enum class ItemUi : std::uint8_t { detail, action, production };
enum class ItemTrigger : std::uint8_t { open, action };

struct ArtworkAlt {
    DefRef condition{};
    serakki::uid::Uid material_uid = 0;
};

struct ArtworkDef {
    serakki::uid::Uid material_uid = 0;
    std::vector<ArtworkAlt> alternatives;
};

struct InitialCounterDef {
    DefRef counter{};
    serakki::counter::state::CounterState state{};
};

struct ItemDef {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef;
    Compiled<ItemUi> ui = ItemUi::detail;
    Compiled<ItemTrigger> trigger = ItemTrigger::open;
    Compiled<ArtworkDef> artwork = ArtworkDef{};
    std::vector<DefRef> groups;
    std::vector<DefIdx> sorted_group_idxs;
    std::uint64_t group_mask64 = 0;
    std::vector<InitialCounterDef> initial_counters;
    bool initial_counters_valid = true;
    std::vector<DefIdx> conditions;
    std::vector<DefIdx> recipes;
    Compiled<std::vector<IntervalDef>> intervals = std::vector<IntervalDef>{};
    std::vector<std::uint32_t> interval_receipts;
    bool intervals_faulty = false;
    Compiled<std::vector<InteractionDef>> interactions = std::vector<InteractionDef>{};
    bool interactions_faulty = false;
};

struct InitialBoardItem {
    DefRef item{};
    std::uint64_t x = 0;
    std::uint64_t y = 0;
};

struct SpaceDef {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef;
    std::uint8_t width = 0;
    std::uint8_t height = 0;
    std::array<std::uint64_t, 64> enabled_rows{};
    std::vector<serakki::grid::Position> enabled_cells;
    std::vector<serakki::grid::Position> disabled_mask;
    std::vector<InitialBoardItem> initial_board;
    bool initial_board_valid = true;
    DefRef atmosphere{};

    [[nodiscard]] bool contains(std::uint64_t x, std::uint64_t y) const noexcept {
        return x < width && y < height && ((enabled_rows[y] & (std::uint64_t{1} << x)) != 0);
    }
};

struct AtmoPhaseDef {
    serakki::uid::Uid uid = 0;
    Clock time{};
};

struct AtmosphereDef {
    serakki::uid::Uid uid = 0;
    DefIdx idx = kNoDef;
    std::vector<AtmoPhaseDef> phases;
};

struct StartConfig {
    Clock time{};
    DefRef current_space{};
    std::vector<DefRef> initial_spaces;
};

struct InteractionHit {
    static constexpr std::uint8_t kNone = 0;
    static constexpr std::uint8_t kApply = 1;
    static constexpr std::uint8_t kReceive = 2;
    static constexpr std::uint8_t kFault = 3;

    std::uint8_t kind = kNone;
    std::uint32_t rule_index = 0;
};

} // namespace neon
