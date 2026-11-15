#pragma once

#include "counter/schema/counter.hpp"
#include "game_config/error/program_diagnostic.hpp"
#include "game_time/schema/game_time.hpp"
#include "item_query/schema/query.hpp"

#include <cstdint>
#include <expected>
#include <memory_resource>
#include <nlohmann/json.hpp>
#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace serakki {

enum class Placement : std::uint8_t { drop, random };
enum class DropInventoryOwner : std::uint8_t { self, interaction_target };
struct DropPrevious {};
struct DropParent {};
struct DropSpace {
    Symbol space_uid;
};
struct DropInventory {
    DropInventoryOwner owner;
    // The owner context is admitted before this operand is read.
    std::expected<Symbol, ProgramDiagnostic> space_uid;
};
using DropDestination = std::variant<DropPrevious, DropParent, DropSpace, DropInventory>;
struct DropTarget {
    Symbol space_uid;
    Position position;
};
struct QuantityBounds {
    std::uint64_t min{}, max{};
};
struct DropSelf {};
struct DropItem {
    std::expected<std::optional<DropTarget>, ProgramDiagnostic> target;
    std::expected<Symbol, ProgramDiagnostic> item_uid;
    std::expected<QuantityBounds, ProgramDiagnostic> quantity;
};
using DropSubject = std::variant<DropSelf, DropItem>;
struct ItemOutcome {
    std::expected<Placement, ProgramDiagnostic> placement;
    std::expected<std::optional<DropDestination>, ProgramDiagnostic> destination;
    std::expected<DropSubject, ProgramDiagnostic> subject;
};
struct CounterOutcome {
    std::expected<Symbol, ProgramDiagnostic> counter_uid;
    // Counter catalog admission precedes delta decoding.
    std::expected<CounterNumber, ProgramDiagnostic> delta;
};
struct CounterTransferOutcome {
    std::expected<Symbol, ProgramDiagnostic> counter_uid;
};
struct TimeOutcome {
    std::expected<GameTime, ProgramDiagnostic> time;
};
struct AtmosphereOutcome {
    std::expected<Symbol, ProgramDiagnostic> atmosphere_uid;
    std::expected<double, ProgramDiagnostic> duration;
};
struct PlaylistOutcome {
    std::expected<Symbol, ProgramDiagnostic> playlist_uid;
};
struct RemoveOutcome {};
struct ReplaceOutcome {
    std::expected<Symbol, ProgramDiagnostic> item_uid;
};
struct MoveOutcome {
    // Interaction context is admitted before decoding this selector.
    std::expected<std::optional<Selector>, ProgramDiagnostic> target;
};
struct OrderSelf {};
struct OrderQuery {
    Symbol item_uid;
    QueryDistance distance;
};
using OrderTarget = std::variant<OrderSelf, OrderQuery>;
struct OrderOutcome {
    std::expected<Symbol, ProgramDiagnostic> production_uid;
    std::expected<OrderTarget, ProgramDiagnostic> target;
};
struct PreviousSpace {};
struct GlobalSpace {
    Symbol space_uid;
};
struct InventorySpace {
    Symbol space_uid;
};
using SpaceDestination = std::variant<PreviousSpace, GlobalSpace, InventorySpace>;
struct SpaceOutcome {
    std::expected<SpaceDestination, ProgramDiagnostic> space;
};
struct SpaceResetOutcome {
    std::expected<Symbol, ProgramDiagnostic> target_space_uid;
    std::expected<Symbol, ProgramDiagnostic> space_uid;
};
struct InvalidOutcome {
    ProgramDiagnostic diagnostic;
};
using OutcomeValue =
    std::variant<CounterOutcome, CounterTransferOutcome, TimeOutcome, AtmosphereOutcome,
                 PlaylistOutcome, RemoveOutcome, ReplaceOutcome, MoveOutcome, OrderOutcome,
                 ItemOutcome, SpaceOutcome, SpaceResetOutcome, InvalidOutcome>;
struct OutcomeLeaf {
    std::expected<Symbol, ProgramDiagnostic> available;
    OutcomeValue value;
};

// These ranges address immutable arrays of this exact prepared program.
struct OutcomeRange {
    std::uint32_t begin{}, count{};
};
enum class OutcomeForm : std::uint8_t { sequence, roll, roll_set };
struct OutcomeBlock {
    std::expected<OutcomeForm, ProgramDiagnostic> form;
    std::expected<Symbol, ProgramDiagnostic> available;
    // Weights are read only after all gates and only for multiple eligible sets.
    std::expected<double, ProgramDiagnostic> weight;
    std::expected<OutcomeRange, ProgramDiagnostic> entries;
};
struct OutcomeRoll {
    std::expected<double, ProgramDiagnostic> chance;
    // A missed roll must not expose a malformed or missing leaf collection.
    std::expected<OutcomeRange, ProgramDiagnostic> outcomes;
};

struct OutcomeProgram {
    explicit OutcomeProgram(std::pmr::memory_resource *memory)
        : blocks(memory), rolls(memory), outcomes(memory) {}
    std::expected<OutcomeForm, ProgramDiagnostic> form;
    // Header Available belongs to Interval/interaction admission, never set choice.
    std::expected<Symbol, ProgramDiagnostic> available;
    // A producer-sharing hint; Board consumers retain their lazy fallback.
    bool prime_board_facts = false;
    // Shape only: Counter operands remain deferred until operation admission.
    bool single_counter_pulse = false;
    std::expected<OutcomeRange, ProgramDiagnostic> alternatives;
    std::pmr::vector<OutcomeBlock> blocks;
    std::pmr::vector<OutcomeRoll> rolls;
    std::pmr::vector<OutcomeLeaf> outcomes;

    [[nodiscard]] std::span<const OutcomeBlock> block_range(OutcomeRange range) const;
    [[nodiscard]] std::span<const OutcomeRoll> roll_range(OutcomeRange range) const;
    [[nodiscard]] std::span<const OutcomeLeaf> outcome_range(OutcomeRange range) const;
};

// Only cold decoding. Definition references remain unresolved until ordinary
// operation admission; malformed unselected branches remain deferred data too.
[[nodiscard]] OutcomeProgram compile_outcome(const nlohmann::ordered_json &source,
                                             std::pmr::memory_resource *memory);

} // namespace serakki
