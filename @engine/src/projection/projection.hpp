#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "movement/movement.hpp"
#include "production/material_allocator.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <optional>
#include <vector>
#include <cstddef>

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class ConditionEvaluator;
class Config;
class Skb3Writer;
struct ItemDef;

struct BoardActorView {
    serakki::identity::Identity id = 0;
    serakki::uid::Uid item_uid = 0;
    serakki::uid::Uid material_uid = 0;
    serakki::grid::Position pos{};
    /*
     * Timings for the Board's Job progress bar. A zero duration omits
     * the progress fields from the projection.
     */
    std::uint64_t remaining_ms = 0;
    std::uint64_t duration_ms = 0;
    bool running = false;
    bool shortcut = false;
};

struct BoardNotice {
    std::uint64_t sequence = 0;
    serakki::uid::Uid dest_space_uid = 0;
    serakki::uid::Uid destroyed_space_uid = 0; // 0 means "rebuilt", nonzero means "destroyed"
    bool home = false;
};

struct BoardView {
    serakki::identity::Identity space = 0;
    serakki::uid::Uid space_uid = 0;
    serakki::uid::Uid atmo_uid = 0;
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
    std::vector<BoardActorView> actors;
};

struct DetailSubject {
    serakki::identity::Identity item_id = 0;
    std::optional<serakki::item::state::ItemState> removed;
    std::uint64_t removed_at = 0;
};

enum class InteractionInvalidation : std::uint8_t { none, unavailable, moved };

struct InteractionTargetView {
    serakki::board::location::Location location{};
    std::optional<SemanticDropOccupant> occupant;
};

struct ActiveInteractionView {
    std::uint64_t id = 0;
    serakki::identity::Identity hold = 0;
    SemanticDropSource source{};
    std::uint64_t target_rev = 0;
    std::optional<InteractionTargetView> target;
    InteractionInvalidation invalidated = InteractionInvalidation::none;
};

struct InstanceFilter {
    std::optional<serakki::identity::Identity> space;
    std::optional<serakki::uid::Uid> definition;
    std::vector<serakki::uid::Uid> definitions;
    std::vector<serakki::identity::Identity> items;
};

class ProjectionService {
  public:
    ProjectionService(
        const Config &cfg,
        ConditionEvaluator &cond,
        MaterialAllocator &alloc,
        MovementService &move
    )
        : cfg_(cfg), cond_(cond), alloc_(alloc), move_(move) {}

    [[nodiscard]] serakki::uid::Uid material_for(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot);
    [[nodiscard]] bool shortcut_available(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot);
    [[nodiscard]] bool control_enabled(
        serakki::runtime::Runtime &world,
        serakki::slot::Slot owner_slot,
        DefIdx recipe_idx,
        std::optional<serakki::identity::Identity> job_id = {}
    );

    [[nodiscard]] BoardView build_board(serakki::runtime::Runtime &world, serakki::identity::Identity space_id);
    static void write_board(
        Skb3Writer &w,
        const BoardView &board,
        std::uint64_t epoch,
        const std::optional<BoardNotice> &notice
    );

    void write_detail(
        Skb3Writer &w,
        serakki::runtime::Runtime &world,
        std::uint64_t watch_id,
        const DetailSubject &subject
    );

    void write_interaction(
        Skb3Writer &w,
        const serakki::runtime::Runtime &world,
        const ActiveInteractionView &inter,
        bool simple_mode
    );

    void write_instances(Skb3Writer &w, const serakki::runtime::Runtime &world, const InstanceFilter &filter) const;
    void write_production_status(Skb3Writer &w, serakki::runtime::Runtime &world, serakki::identity::Identity owner_id);
    void write_board_text(Skb3Writer &w, const serakki::runtime::Runtime &world, serakki::identity::Identity space_id) const;
    void write_inspect_item(Skb3Writer &w, const serakki::runtime::Runtime &world, serakki::identity::Identity selected_item) const;

  private:
    [[nodiscard]] ConditionResult
    eval_recipe_gate(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, DefIdx condition_idx, bool explain);

    struct LineViewState {
        serakki::uid::Uid recipe_uid = 0;
        std::uint64_t runtime_ms = 0;
        std::size_t input_count = 0;
        bool visible = false;
        bool enabled = false;
        bool controllable = false;
        bool paid = false;
        bool material_ready = false;
        bool play_ready = false;
        bool can_cancel = false;
        struct WorkInfo {
            serakki::identity::Identity id = 0;
            std::uint64_t remaining_ms = 0;
            std::uint64_t duration_ms = 0;
        };
        std::optional<WorkInfo> work;
        std::optional<std::vector<MaterialAllocator::Availability>> readiness;
        std::optional<ConditionResult> blocking_hint;
    };

    LineViewState build_detail_line(
        serakki::runtime::Runtime &world,
        const ItemDef &item,
        DefIdx recipe_idx,
        serakki::slot::Slot owner_slot,
        std::optional<serakki::slot::Slot> active_job_slot
    );
    static void write_detail_line(Skb3Writer &w, const LineViewState &line);

    const Config &cfg_;
    ConditionEvaluator &cond_;
    MaterialAllocator &alloc_;
    MovementService &move_;
};

} // namespace neon
