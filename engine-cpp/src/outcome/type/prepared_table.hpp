#pragma once

#include "game_runtime/service/runtime_state.hpp"
#include "outcome/schema/outcome_program.hpp"

#include <stdexcept>
#include <utility>

namespace serakki {

// All references remain immutable and live through preparation/application. Self
// receipts belong to subject_state, independently of authored definitions or facts.
struct TableContext {
    Symbol definitions_uid;
    const RuntimeState &subject_state;
    const RuntimeItem &subject;
    BoardLocation origin, placement_origin;
    const RuntimeState &context_state;
    // Omitted RuntimeId is the optional captured interaction target.
    RuntimeId interaction_target_id{};
};

struct ResolvedDropPrevious {
    RuntimeId space{};
};
struct ResolvedDropParent {
    RuntimeId origin_space{};
};
struct ResolvedDropSpace {
    Symbol space_uid;
};
struct ResolvedDropInventory {
    RuntimeId owner_item_id{};
    Symbol space_uid;
    bool owner_is_self;
};
using ResolvedDropDestination = std::variant<ResolvedDropPrevious, ResolvedDropParent,
                                             ResolvedDropSpace, ResolvedDropInventory>;
struct ResolvedItemDrop {
    Symbol item_uid;
    std::uint64_t quantity;
    Placement placement;
    std::optional<ResolvedDropDestination> destination;
    std::optional<DropTarget> target;
};
struct ResolvedSelfDrop {
    RuntimeId owner_item_id{};
    Placement placement;
    std::optional<ResolvedDropDestination> destination;
};
struct ResolvedCounter {
    RuntimeId item_id{};
    Symbol item_uid, counter_uid;
    CounterNumber delta;
};
struct ResolvedCounterTransfer {
    RuntimeId owner_item_id{};
    Symbol counter_uid;
};
struct ResolvedTime {
    GameTime time;
};
struct ResolvedAtmosphere {
    RuntimeId space{};
    Symbol atmosphere_uid;
    double duration;
};
struct ResolvedPlaylist {
    Symbol playlist_uid;
};
struct ResolvedRemove {
    RuntimeId owner_item_id{};
};
struct ResolvedReplace {
    RuntimeId owner_item_id{};
    Symbol item_uid;
};
struct ResolvedMove {
    RuntimeId owner_item_id{};
    Symbol owner_item_uid;
    std::optional<Selector> target;
};
struct OrderCandidateRange {
    std::uint32_t begin{}, count{};
};
struct ResolvedOrder {
    RuntimeId self_item_id{};
    Symbol production_uid;
    const RuntimeState *subject_state;
    const RuntimeState *condition_context_state;
    OrderCandidateRange candidates;
};
struct ResolvedSpaceOutcome {
    // Global UID is resolved during application. Previous pins its exact instance.
    RuntimeId space{};
    Symbol space_uid;
};
struct ResolvedInventory {
    RuntimeId owner_item_id{};
    Symbol space_uid;
};
struct ResolvedSpaceReset {
    RuntimeId space{};
    Symbol space_uid, target_space_uid;
};
using ResolvedOutcome =
    std::variant<ResolvedCounter, ResolvedCounterTransfer, ResolvedTime, ResolvedAtmosphere,
                 ResolvedPlaylist, ResolvedRemove, ResolvedReplace, ResolvedMove, ResolvedOrder,
                 ResolvedItemDrop, ResolvedSelfDrop, ResolvedSpaceOutcome, ResolvedInventory,
                 ResolvedSpaceReset>;

class PreparedTable {
    // Lease retires after every container/identity that uses this resource.
    std::shared_ptr<RuntimeMemory> memory_;
    static std::shared_ptr<RuntimeMemory> require_memory(std::shared_ptr<RuntimeMemory> memory) {
        if (!memory)
            throw std::invalid_argument("PreparedTable requires a memory owner");
        return memory;
    }

  public:
    PreparedTable(const RuntimeState &facts, const TableContext &context,
                  std::shared_ptr<RuntimeMemory> memory)
        : memory_(require_memory(std::move(memory))), condition_snapshot(facts),
          origin(context.origin), placement_origin(context.placement_origin),
          origin_item_id(context.subject.id), outcomes(memory_.get()), candidates(memory_.get()) {}
    PreparedTable(const PreparedTable &) = delete;
    PreparedTable &operator=(const PreparedTable &) = delete;
    PreparedTable(PreparedTable &&) noexcept = default;
    PreparedTable &operator=(PreparedTable &&) = delete;

    const RuntimeState &condition_snapshot;
    BoardLocation origin, placement_origin;
    RuntimeId origin_item_id{};
    std::pmr::vector<ResolvedOutcome> outcomes;
    std::pmr::vector<RuntimeItem> candidates;

    [[nodiscard]] std::span<const RuntimeItem> order_candidates(OrderCandidateRange range) const;
};

} // namespace serakki
