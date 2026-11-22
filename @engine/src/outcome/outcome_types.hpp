#pragma once

#include "board-location/schema/location.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "identity/schema/identity.hpp"
#include "condition/condition.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "config/config_types.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <variant>
#include <vector>

namespace neon {

struct HeldRefusal {
    serakki::identity::Identity item = 0;
};

struct OrderRefusal {};

enum class MoveBlockReason : std::uint8_t { no_route, no_interaction };

struct MoveRefusal {
    MoveBlockReason reason = MoveBlockReason::no_route;
};

struct FullRefusal {};

struct SpaceRefusal {
    serakki::identity::Identity space = 0;
    serakki::uid::Uid def_uid = 0;
};

enum class DestFailReason : std::uint8_t { missing_owner, missing_previous, self_inventory, full };

struct DestRefusal {
    DestFailReason reason = DestFailReason::full;
};

struct InteractionRefusal {
    serakki::uid::Uid rule_uid = 0;
    bool receiver = false;
    serakki::identity::Identity changed_item = 0;
    ConditionResult condition{};
};

using RefusalReason = std::variant<
    HeldRefusal,
    OrderRefusal,
    MoveRefusal,
    FullRefusal,
    SpaceRefusal,
    DestRefusal,
    InteractionRefusal>;

struct OutcomeRefusal {
    RefusalReason reason;
    std::string message;
};

using OutcomeStatus = std::expected<void, OutcomeRefusal>;

Failure outcome_refusal_to_failure(const OutcomeRefusal &refusal);

// --- Selected Plan (immutable resolved outcomes before mutation) ---

struct SelectedDest {
    DestKind kind = DestKind::global;
    bool owner_is_self = true;
    serakki::identity::Identity owner_id = 0;
    serakki::identity::Identity captured_space = 0;
    DefRef space{};
};

struct SelectedCounter {
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid owner_uid = 0;
    DefRef counter{};
    CounterVal delta{};
};

struct SelectedTransfer {
    serakki::identity::Identity owner_id = 0;
    DefRef counter{};
};

struct SelectedClock {
    Clock time{};
};

struct SelectedAtmo {
    serakki::identity::Identity space = 0;
    serakki::uid::Uid atmo_uid = 0;
    std::uint64_t duration_ms = 0;
};

struct SelectedPlaylist {
    DefRef playlist{};
};

struct SelectedRemove {
    serakki::identity::Identity owner_id = 0;
};

struct SelectedReplace {
    serakki::identity::Identity owner_id = 0;
    DefRef next_item{};
};

struct SelectedSpaceNav {
    SelectedDest dest{};
};

struct SelectedSpaceReset {
    DefRef new_def{};
    serakki::identity::Identity target_space_id = 0;
    DefRef target_global_def{}; // uid != 0 if explicit named global target
};

struct SelectedItemDrop {
    bool is_self = false;
    serakki::identity::Identity self_id = 0;
    DefRef item{};
    std::uint64_t quantity = 1;
    PlacementKind placement = PlacementKind::drop;
    std::optional<SelectedDest> dest;
    std::optional<SpawnTarget> target;
    serakki::identity::Identity origin_item = 0;
    serakki::board::location::Location anchor{};
};

struct SelectedMove {
    serakki::identity::Identity owner_id = 0;
    DefRef owner_def{};
    std::optional<Selector> target;
};

struct OrderCandidate {
    serakki::identity::Identity id = 0;
    DefIdx def_idx = kNoDef;
    serakki::board::location::Location loc{};
};

struct SelectedOrder {
    bool is_self = false;
    serakki::identity::Identity self_id = 0;
    serakki::uid::Uid recipe_uid = 0;
    std::uint32_t cand_begin = 0;
    std::uint32_t cand_count = 0;
};

using SelectedEffect = std::variant<
    SelectedCounter,
    SelectedTransfer,
    SelectedClock,
    SelectedAtmo,
    SelectedPlaylist,
    SelectedRemove,
    SelectedReplace,
    SelectedSpaceNav,
    SelectedSpaceReset,
    SelectedItemDrop,
    SelectedMove,
    SelectedOrder>;

struct OutcomeFrame {
    EvalFrame eval;
    serakki::board::location::Location placement_anchor{};
    serakki::identity::Identity interaction_target = 0;
};

struct SelectedPlan {
    serakki::runtime::undo::Mark pop_mark = 0;
    serakki::runtime::undo::Mark self_mark = 0;
    serakki::runtime::undo::Mark ctx_mark = 0;
    serakki::board::location::Location origin{};
    serakki::identity::Identity origin_item = 0;
    DefRef owner_def{};
    bool fast_counters = false;
    std::vector<SelectedEffect> effects;
    std::vector<OrderCandidate> order_candidates;

    void clear() noexcept {
        effects.clear();
        order_candidates.clear();
        fast_counters = false;
    }

    [[nodiscard]] bool empty() const noexcept { return effects.empty(); }
};

} // namespace neon
