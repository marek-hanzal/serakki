// long-file: 268 lines; Movement's placement, routing and settlement interfaces share the Board and contact types.
#pragma once

#include "skb3-drop/schema/kind.hpp"
#include "skb3-drop/schema/reason.hpp"
#include "board-location/schema/location.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "outcome/outcome_types.hpp"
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

namespace serakki::runtime {
class Runtime;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
class Records;
}

namespace neon {

class OutcomePlanner;
class OutcomeExecutor;
class ConditionEvaluator;
class Config;

struct ReceiveCommand {
    serakki::identity::Identity source = 0;
    serakki::identity::Identity source_rev = 0;
    serakki::identity::Identity target = 0;
    serakki::identity::Identity target_rev = 0;
};

struct ReceiveResult {
    serakki::item::record::InteractionRecord interaction{};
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
    serakki::skb3::drop::Reason reason = serakki::skb3::drop::Reason::blocked;
    serakki::identity::Identity id = 0;
    serakki::identity::Identity target = 0;
};

using DropResult = std::variant<DropMoved, DropSwapped, DropInteracted, DropIgnored, DropRejected>;

// Placement search: Manhattan-ring nearest-empty or random enabled-cell placement.
class PlacementPlanner {
  public:
    explicit PlacementPlanner(const Config &cfg) : cfg_(cfg) {}

    [[nodiscard]] std::expected<std::span<const serakki::grid::Position>, OutcomeRefusal> plan_cells(
        const serakki::runtime::Runtime &world,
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

    [[nodiscard]] const InteractionDef *select_contact(DefIdx dragged, DefIdx target) const noexcept;

    [[nodiscard]] serakki::skb3::drop::Kind preview_drop(const serakki::runtime::Runtime &world, const DropCommand &cmd) const;

    DropResult execute_drop(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const DropCommand &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    ReceiveResult execute_receive(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const ReceiveCommand &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    OutcomeStatus execute_move(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const SelectedMove &mv,
        serakki::runtime::undo::Mark pop_mark,
        serakki::random::RandomService &random,
        std::uint16_t &remaining_moves,
        OutcomeExecutor &executor
    );

  private:
    struct Step {
        serakki::grid::Position cell{};
        serakki::slot::Slot contact_slot = kNoSlot;
    };

    struct QueueEntry {
        std::uint16_t cell = 0;
        std::uint16_t first = 0;
    };

    struct DropPlan {
        serakki::skb3::drop::Kind kind = serakki::skb3::drop::Kind::reject;
        serakki::skb3::drop::Reason reason = serakki::skb3::drop::Reason::blocked;
        serakki::slot::Slot source_slot = kNoSlot;
        serakki::slot::Slot target_slot = kNoSlot;
        const InteractionDef *contact = nullptr;
    };

    template <typename Cmd>
    DropPlan classify_drop(const serakki::runtime::Runtime &world, const Cmd &cmd) const;

    template <typename Cmd>
    DropResult run_drop(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const Cmd &cmd,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    std::optional<Step> route_step(
        const serakki::runtime::Runtime &world,
        serakki::slot::Slot source_slot,
        const std::optional<Selector> &target_sel,
        serakki::random::RandomService &random
    );

    OutcomeStatus run_interaction(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::runtime::undo::Mark pop_mark,
        serakki::slot::Slot source_slot,
        serakki::slot::Slot target_slot,
        const InteractionDef &contact,
        serakki::random::RandomService &random,
        OutcomeExecutor &executor
    );

    const Config &cfg_;
    ConditionEvaluator &cond_;
    OutcomePlanner &planner_;

    // Pre-allocated zero-malloc BFS scratch (4096 cells max for 64x64 board).
    std::array<QueueEntry, 4096> queue_{};
};

} // namespace neon
