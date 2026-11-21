// long-file: 276 lines; PlacementPlanner and MovementService interfaces and command/result value types.
#pragma once

#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "outcome/outcome_types.hpp"
#include "protocol/skb3.hpp"
#include "world/receipts.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <array>
#include <cstdint>
#include <expected>
#include <optional>
#include <span>
#include <variant>
#include <vector>
#include <cstddef>

namespace serakki::random {
class RandomService;
}

namespace neon {

class OutcomePlanner;
class OutcomeExecutor;
class ConditionEvaluator;
class Config;
class World;

struct ReceiveCommand {
    serakki::identity::Identity source = 0;
    serakki::identity::Identity source_rev = 0;
    serakki::identity::Identity target = 0;
    serakki::identity::Identity target_rev = 0;
};

struct ReceiveResult {
    InteractionReceipt event{};
    std::uint32_t source_before = 0;
    std::uint32_t target_before = 0;
    std::optional<std::uint32_t> source_after;
    std::optional<std::uint32_t> target_after;
};

struct SemanticDropSource {
    serakki::identity::Identity id = 0;
    serakki::uid::Uid def_uid = 0;
    serakki::board::location::Location location{};
};

struct ExactDropSource {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity rev = 0;
    serakki::board::location::Location location{};
};

struct SemanticDropOccupant {
    serakki::identity::Identity id = 0;
    serakki::uid::Uid def_uid = 0;
};

struct ExactDropOccupant {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity rev = 0;
};

struct SemanticDropCommand {
    serakki::identity::Identity hold = 0;
    SemanticDropSource source{};
    serakki::board::location::Location target{};
    std::optional<SemanticDropOccupant> occupant;
};

struct ExactDropCommand {
    serakki::identity::Identity hold = 0;
    ExactDropSource source{};
    serakki::board::location::Location target{};
    std::optional<ExactDropOccupant> occupant;
};

using DropCommand = std::variant<SemanticDropCommand, ExactDropCommand>;

struct MovedActor {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity rev = 0;
    serakki::board::location::Location previous{};
    serakki::board::location::Location location{};
};

struct CurrentActor {
    serakki::identity::Identity id = 0;
    serakki::uid::Uid def_uid = 0;
    serakki::identity::Identity rev = 0;
    serakki::board::location::Location location{};
};

struct InteractedActor {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity prev_rev = 0;
    serakki::board::location::Location previous{};
    std::optional<CurrentActor> current;
};

struct InteractedTarget {
    InteractedActor actor{};
    serakki::uid::Uid def_uid = 0;
};

struct DropMoved {
    MovedActor actor{};
};

struct DropSwapped {
    MovedActor source{};
    MovedActor target{};
};

struct DropInteracted {
    serakki::uid::Uid rule_uid = 0;
    ContactOn on = ContactOn::apply;
    InteractedActor source{};
    InteractedTarget target{};
};

struct DropIgnored {
    serakki::identity::Identity id = 0;
    serakki::board::location::Location location{};
};

struct DropRejected {
    skb3::DropRejectedReason reason = skb3::DropRejectedReason::blocked;
    serakki::identity::Identity id = 0;
    serakki::identity::Identity target = 0;
};

using DropResult = std::variant<DropMoved, DropSwapped, DropInteracted, DropIgnored, DropRejected>;

struct SelectedContact {
    const InteractionDef *rule = nullptr;
    InteractionHeader header{};
};

// Placement search: Manhattan-ring nearest-empty or random enabled-cell placement.
class PlacementPlanner {
  public:
    explicit PlacementPlanner(const Config &cfg) : cfg_(cfg) {}

    [[nodiscard]] std::expected<std::span<const serakki::grid::Position>, OutcomeRefusal> plan_cells(
        const World &world,
        serakki::slot::Slot space_slot,
        serakki::grid::Position anchor,
        PlacementKind kind,
        std::uint64_t quantity,
        serakki::slot::Slot ignored_self_slot,
        serakki::random::RandomService &random,
        bool is_dest_error
    );

  private:
    const Config &cfg_;
    std::vector<serakki::grid::Position> out_;
    std::array<std::uint64_t, 64> occ_{};
};

// Routing, BFS pathfinding, Wander, Apply/Receive interaction, and Drop execution.
class MovementService {
  public:
    MovementService(const Config &cfg, ConditionEvaluator &cond, OutcomePlanner &planner)
        : cfg_(cfg), cond_(cond), planner_(planner) {}

    [[nodiscard]] std::optional<SelectedContact> select_contact(DefIdx dragged, DefIdx target) const;

    [[nodiscard]] skb3::DropKind preview_drop(const World &world, const DropCommand &cmd) const;

    DropResult execute_drop(
        World &world,
        ReceiptArena &receipts,
        const DropCommand &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    ReceiveResult execute_receive(
        World &world,
        ReceiptArena &receipts,
        const ReceiveCommand &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    OutcomeStatus execute_move(
        World &world,
        ReceiptArena &receipts,
        const SelectedMove &mv,
        std::size_t pop_mark,
        serakki::random::RandomService &random,
        std::uint16_t &remaining_moves,
        OutcomeExecutor &executor
    );

  private:
    struct Step {
        serakki::grid::Position cell{};
        serakki::slot::Slot contact_slot = kNoSlot;
    };

    struct BfsCell {
        std::uint32_t seen_epoch = 0;
        std::uint32_t endpoint_epoch = 0;
        serakki::slot::Slot endpoint_slot = kNoSlot;
    };

    struct QueueEntry {
        std::uint16_t cell = 0;
        std::uint16_t first = 0;
    };

    struct DropPlan {
        skb3::DropKind kind = skb3::DropKind::reject;
        skb3::DropRejectedReason reason = skb3::DropRejectedReason::blocked;
        serakki::slot::Slot source_slot = kNoSlot;
        serakki::slot::Slot target_slot = kNoSlot;
        std::optional<SelectedContact> contact;
    };

    template <typename Cmd>
    DropPlan classify_drop(const World &world, const Cmd &cmd) const;

    template <typename Cmd>
    DropResult run_drop(
        World &world,
        ReceiptArena &receipts,
        const Cmd &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    std::optional<Step> route_step(
        const World &world,
        serakki::slot::Slot source_slot,
        const std::optional<Selector> &target_sel,
        serakki::random::RandomService &random
    );

    OutcomeStatus run_interaction(
        World &world,
        ReceiptArena &receipts,
        std::size_t pop_mark,
        serakki::slot::Slot source_slot,
        serakki::slot::Slot target_slot,
        const SelectedContact &contact,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    [[nodiscard]] bool is_free(std::uint8_t x, std::uint8_t y, const SpaceDef &sdef) const noexcept;

    const Config &cfg_;
    ConditionEvaluator &cond_;
    OutcomePlanner &planner_;

    // Pre-allocated zero-malloc BFS scratch (4096 cells max for 64x64 board).
    std::array<std::uint64_t, 64> occ_{};
    std::array<BfsCell, 4096> cells_{};
    std::array<QueueEntry, 4096> queue_{};
    std::uint32_t epoch_ = 0;
};

} // namespace neon
