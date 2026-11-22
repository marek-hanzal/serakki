// long-file: 650 lines; cohesive command router for all 22 SKB3 gameplay, UI, and Studio commands.
#include "session/session.hpp"
#include "board/fn/occupant.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/outcome_types.hpp"
#include "production/production.hpp"
#include "projection/projection.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_reader.hpp"
#include "session/presentation.hpp"
#include "simulation/simulation.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>
#include <variant>

namespace serakki::random {
class RandomService;
}

namespace neon {

using serakki::runtime::Runtime;

using serakki::item::record::DisappearRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::SpawnRecord;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::grid::Position;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

enum class OriginKind : std::uint8_t {
    tool = 0,
    board_bare = 1,
    board_ui = 2,
    detail_ui = 3,
};

OriginKind read_origin(Skb3Reader &r) noexcept {
    const std::uint8_t tag = r.u8();
    switch (tag) {
    case 0: return OriginKind::tool;
    case 1: return OriginKind::board_bare;
    case 2:
        (void)r.safe_int(false); // boardEpoch
        return OriginKind::board_ui;
    case 3:
        (void)r.safe_int(false); // watchId
        return OriginKind::detail_ui;
    default:
        r.fail();
        return OriginKind::tool;
    }
}

void check_non_ui_origin(OriginKind k) {
    if (k != OriginKind::tool && k != OriginKind::board_bare) bad_msg("Invalid origin kind.");
}

void check_ui_origin(OriginKind k) {
    if (k == OriginKind::board_bare) bad_msg("Invalid UI origin kind.");
}

struct ItemRef {
    Identity item = 0;
    Identity rev = 0;
    Uid def_uid = 0;
    BoardLocation loc{};
    bool exact = false;
};

ItemRef read_item_ref(Skb3Reader &r) noexcept {
    ItemRef ref{};
    const std::uint8_t tag = r.u8();
    if (tag == 0U) {
        ref.exact = false;
        ref.item = r.safe_int(true);
        ref.def_uid = r.uid();
        ref.loc = r.read_loc();
    } else if (tag == 1U) {
        ref.exact = true;
        ref.item = r.safe_int(true);
        ref.rev = r.safe_int(true);
    } else {
        r.fail();
    }
    return ref;
}

Slot resolve_item_ref(const Runtime &w, const ItemRef &ref) {
    const Slot s = w.items().find(ref.item);
    if (ref.exact) {
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, ref.item}}, "Item missing.");
        if (w.items().revision(s) != ref.rev)
            throw Failure(WireErrorCode::revision_conflict, {{FailureField::entity_id, ref.item}}, "Stale revision.");
        return s;
    }
    if (s == kNoSlot || w.item_uid(s) != ref.def_uid || w.items().location(s) != ref.loc) {
        throw Failure(
            WireErrorCode::board_item_reference_conflict,
            {{FailureField::item_id, ref.item}},
            "Item reference conflict."
        );
    }
    return s;
}

InteractionTargetView read_slot_target(Skb3Reader &r) noexcept {
    InteractionTargetView out{r.read_loc(), {}};
    if (r.read_bool()) {
        out.occupant = SemanticDropOccupant{r.safe_int(true), r.uid()};
    }
    return out;
}

struct ExactTarget {
    BoardLocation location{};
    std::optional<ExactDropOccupant> occupant;
};

ExactTarget read_exact_target(Skb3Reader &r) noexcept {
    ExactTarget out{r.read_loc(), {}};
    if (r.read_bool()) {
        out.occupant = ExactDropOccupant{r.safe_int(true), r.safe_int(true)};
    }
    return out;
}

SemanticDropCommand read_semantic_drop(Skb3Reader &r, Identity hold) noexcept {
    const Identity item = r.safe_int(true);
    const Uid uid = r.uid();
    const BoardLocation loc = r.read_loc();
    const auto tgt = read_slot_target(r);
    return SemanticDropCommand{hold, {item, uid, loc}, tgt.location, tgt.occupant};
}

ExactDropCommand read_exact_drop(Skb3Reader &r) noexcept {
    const Identity hold = r.read_bool() ? r.safe_int(true) : 0;
    const Identity item = r.safe_int(true);
    const Identity rev = r.safe_int(true);
    const BoardLocation loc = r.read_loc();
    const auto tgt = read_exact_target(r);
    return ExactDropCommand{hold, {item, rev, loc}, tgt.location, tgt.occupant};
}

} // namespace

TerminalResult Session::retire_item(Slot item_slot) {
    const Identity id = runtime_.items().id(item_slot);
    if (runtime_.items().hold(item_slot) != 0)
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
    const BoardLocation loc = runtime_.items().location(item_slot);
    const Uid uid = runtime_.item_uid(item_slot);
    records_.append(DisappearRecord{id, uid, loc, 0, true});
    const auto root_capture = records_.append_item_retirement(
        runtime_.retire_item_tree(item_slot, cfg_->start().current_space.uid)
    );
    if (!root_capture) throw std::logic_error("Exact retirement lost its terminal capture.");
    return TerminalResult{*root_capture};
}

JobSnapshot Session::start_line(Slot owner_slot, DefIdx recipe_idx, bool require_visible) {
    const serakki::runtime::undo::Mark mark = runtime_.undo_mark();
    const DefIdx def_idx = runtime_.items().definition_index(owner_slot);
    EvalFrame ef{
        runtime_,
        mark,
        mark,
        mark,
        owner_slot,
        runtime_.items().id(owner_slot),
        runtime_.items().location(owner_slot),
        {cfg_->item(def_idx).uid, def_idx},
    };
    if (require_visible) {
        const DefIdx visible_idx = cfg_->recipe(recipe_idx).visible_idx;
        if (visible_idx != kNoDef && !cond_.evaluate_bound(visible_idx, ef, false).active)
            throw Failure(WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }
    auto started = prod_.start(runtime_, records_, owner_slot, recipe_idx, ef);
    if (!started) throw start_refusal_to_failure(started.error());
    const auto &j = runtime_.jobs()[*started];
    return {j.id, runtime_.items().id(owner_slot), cfg_->recipe(j.recipe_idx).uid, j.duration_ms,
            runtime_.job_remaining_ms(*started)};
}

void Session::cancel_job(Slot job_slot) {
    if (auto res = prod_.cancel(runtime_, records_, job_slot); !res) {
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, res.error()}}, "Item is held.");
    }
}

CommandResult Session::dispatch_command(skb3::CommandOp op, Skb3Reader &r, RandomService &candidate_rng) {
    const auto &items = runtime_.items();
    switch (op) {
    case skb3::CommandOp::ui_item_activate:
    case skb3::CommandOp::ui_production_start:
    case skb3::CommandOp::ui_production_cancel_job:
    case skb3::CommandOp::ui_interaction_start:
    case skb3::CommandOp::ui_interaction_cancel:
    case skb3::CommandOp::ui_interaction_execute:
        return dispatch_ui_command(op, r, candidate_rng);

    case skb3::CommandOp::session_preferences: {
        const bool simple = r.read_bool();
        require_wire_complete(r);
        cand_simple_mode_ = simple;
        return std::monostate{};
    }
    case skb3::CommandOp::world_set_time: {
        const auto time_of_day_ms = r.safe_int(false);
        require_wire_complete(r);
        const auto t = Clock::admit_integer(time_of_day_ms);
        if (!t) throw Failure(WireErrorCode::invalid_runtime, "World time out of range.");
        runtime_.set_time(*t);
        return std::monostate{};
    }
    case skb3::CommandOp::game_start: {
        require_wire_complete(r);
        if (runtime_.current_space() != 0 || items.count() != 0 || runtime_.spaces().count() != 0) {
            throw Failure(
                WireErrorCode::runtime_not_empty,
                {{FailureField::item_count, static_cast<std::uint64_t>(items.count())}},
                "The Game runtime is already initialized."
            );
        }
        for (const DefRef &sp_ref : cfg_->start().initial_spaces) {
            if (!sp_ref.found()) {
                throw Failure(
                    WireErrorCode::space_not_found,
                    {{FailureField::space_uid, sp_ref.uid}},
                    "Initial Space definition is missing."
                );
            }
            (void)runtime_.ensure_global_space(sp_ref.idx, &records_);
        }
        const Slot home = runtime_.spaces().find(0, cfg_->start().current_space.uid);
        if (home == kNoSlot)
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, cfg_->start().current_space.uid}},
                "Home Space was not initialized."
            );
        runtime_.set_current_space(runtime_.spaces()[home].id);
        return std::monostate{};
    }
    case skb3::CommandOp::item_spawn: {
        const Uid uid = r.uid();
        std::optional<BoardLocation> supplied;
        if (r.read_bool()) supplied = r.read_loc();
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_item(uid);
        if (def_idx == kNoDef) {
            throw Failure(
                WireErrorCode::item_not_found,
                {{FailureField::item_uid, uid}},
                "Item definition is missing."
            );
        }
        const Identity sp_id = supplied ? supplied->space : runtime_.current_space();
        const Slot sp_slot = runtime_.spaces().find(sp_id);
        if (sp_slot == kNoSlot) {
            std::vector<FailureRef> refs;
            if (sp_id) refs.emplace_back(FailureField::space, sp_id);
            throw Failure(WireErrorCode::space_not_found, std::move(refs), "Space has no active Board.");
        }
        const auto &sdef = cfg_->space(runtime_.spaces()[sp_slot].active_def);
        const Position anchor = supplied ? *supplied : Position{sdef.width / 2U, sdef.height / 2U};
        auto cells = place_.plan_cells(
            runtime_, sp_slot, anchor, PlacementKind::drop, 1, kNoSlot, candidate_rng, false
        );
        if (!cells) throw outcome_refusal_to_failure(cells.error());
        const Position pt = (*cells)[0];
        const Slot spawned = runtime_.spawn_item(def_idx, sp_slot, pt.x, pt.y);
        records_.append(SpawnRecord{items.id(spawned), uid, 0, {pt, sp_id}});
        return spawned;
    }
    case skb3::CommandOp::interaction_hold: {
        const Identity item = r.safe_int(true);
        const Uid uid = r.uid();
        const BoardLocation loc = r.read_loc();
        require_wire_complete(r);
        const Slot s = items.find(item);
        if (s == kNoSlot || runtime_.item_uid(s) != uid || items.location(s) != loc || items.hold(s) != 0)
            return std::optional<HoldResult>{std::nullopt};
        return std::optional<HoldResult>{HoldResult{item, runtime_.hold_item(s)}};
    }
    case skb3::CommandOp::interaction_release: {
        const Identity id = r.safe_int(true);
        const Identity hold = r.safe_int(true);
        require_wire_complete(r);
        if (const Slot s = items.find(id); s != kNoSlot && items.hold(s) == hold) {
            runtime_.release_hold(s);
        }
        return std::monostate{};
    }
    case skb3::CommandOp::item_remove: {
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        if ((origin != OriginKind::tool && origin != OriginKind::board_ui) || (origin == OriginKind::tool) != ref.exact)
            bad_msg("Removal reference does not match origin.");
        const Slot s = resolve_item_ref(runtime_, ref);
        if (const Identity space = items.location(s).space; space != runtime_.current_space()) {
            throw Failure(
                WireErrorCode::item_outside_active_space,
                {{FailureField::item_id, ref.item}, {FailureField::space, space}},
                "Item is not in the active Space."
            );
        }
        return retire_item(s);
    }
    case skb3::CommandOp::studio_show_space: {
        const Identity sp_id = r.safe_int(true);
        require_wire_complete(r);
        if (runtime_.spaces().find(sp_id) == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space not initialized.");
        }
        runtime_.set_current_space(sp_id);
        return std::monostate{};
    }
    case skb3::CommandOp::studio_relocate_item: {
        const Identity id = r.safe_int(true);
        const BoardLocation dst = r.read_loc();
        require_wire_complete(r);
        const Slot s = items.find(id);
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, id}}, "Item does not exist.");
        if (items.hold(s) != 0)
            throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
        Slot anc = runtime_.spaces().find(dst.space);
        while (anc != kNoSlot && runtime_.spaces()[anc].owner_id != 0) {
            const Identity o = runtime_.spaces()[anc].owner_id;
            if (o == id) {
                throw Failure(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "inventory:self"}},
                    "inventory:self"
                );
            }
            const Slot p = items.find(o);
            if (p == kNoSlot) break;
            anc = items.space_slot(p);
        }
        const Slot dst_sp = runtime_.spaces().find(dst.space);
        if (dst_sp == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, dst.space}}, "Space missing.");
        }
        const auto &board = runtime_.spaces()[dst_sp];
        const auto &sdef = cfg_->space(board.active_def);
        const Slot occ = serakki::board::occupant(board, dst.x, dst.y);
        if (!sdef.contains(dst.x, dst.y) || (occ != kNoSlot && occ != s)) {
            throw Failure(WireErrorCode::placement_unavailable, {{FailureField::reason, "board:full"}}, "board:full");
        }
        const BoardLocation prev = items.location(s);
        const Uid uid = runtime_.item_uid(s);
        if (prev == dst)
            (void)runtime_.revise_item(s);
        else
            runtime_.relocate_item(s, dst_sp, dst.x, dst.y, true);
        records_.append(PlaceRecord{id, uid, prev, dst, id});
        return RelocationResult{id, uid, prev, dst};
    }
    case skb3::CommandOp::studio_reset_space: {
        const Identity sp_id = r.safe_int(true);
        const Uid sp_uid = r.uid();
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_space(sp_uid);
        if (def_idx == kNoDef)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, sp_uid}}, "Space def missing.");
        const Slot sp_slot = runtime_.spaces().find(sp_id);
        if (sp_slot == kNoSlot)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space missing.");
        runtime_.reset_space(sp_slot, def_idx, records_, cfg_->start().current_space.uid);
        return std::monostate{};
    }
    case skb3::CommandOp::production_start:
    case skb3::CommandOp::item_activate: {
        const bool is_act = (op == skb3::CommandOp::item_activate);
        const OriginKind origin = read_origin(r);
        ItemRef ref{};
        Identity owner_id = 0;
        Uid recipe_uid = 0;
        if (is_act) {
            ref = read_item_ref(r);
            owner_id = ref.item;
        } else {
            owner_id = r.safe_int(true);
            recipe_uid = r.uid();
        }
        require_wire_complete(r);
        check_non_ui_origin(origin);
        if (is_act) {
            if (ref.exact) bad_msg("Activation requires Board reference.");
            (void)resolve_item_ref(runtime_, ref);
            if (ref.loc.space != runtime_.current_space()) {
                throw Failure(
                    WireErrorCode::board_item_reference_conflict,
                    {{FailureField::item_id, owner_id}},
                    "Item not in active Space."
                );
            }
        }
        const Slot owner = items.find(owner_id);
        if (owner == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Owner missing.");
        const DefIdx def_idx = items.definition_index(owner);
        DefIdx ridx = cfg_->find_recipe(def_idx, recipe_uid);
        if (is_act) {
            const auto &idef = cfg_->item(def_idx);
            if (idef.recipes.size() != 1)
                throw Failure(WireErrorCode::action_line_unavailable, "Action requires exactly one recipe.");
            ridx = idef.recipes.front();
        }
        if (ridx == kNoDef) {
            throw Failure(
                WireErrorCode::production_line_not_found,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe_uid}},
                "Production recipe missing."
            );
        }
        return start_line(owner, ridx, is_act);
    }
    case skb3::CommandOp::production_cancel_job: {
        const OriginKind origin = read_origin(r);
        const Identity owner_id = r.safe_int(true);
        const Identity job_id = r.safe_int(true);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        const Slot js = runtime_.jobs().find(job_id);
        if (js == kNoSlot || items.id(runtime_.jobs()[js].owner_slot) != owner_id) return false;
        cancel_job(js);
        return true;
    }
    case skb3::CommandOp::simulation_advance: {
        const std::uint64_t steps = r.safe_int(false);
        require_wire_complete(r);
        if (steps > 6000) bad_msg("Simulation advancement exceeds 6000 steps.");
        sim_.advance(runtime_, records_, candidate_rng, steps);
        return AdvanceResult{steps, steps * kStepMs};
    }
    case skb3::CommandOp::interaction_drop: {
        const std::uint8_t kind = r.u8();
        DropCommand cmd;
        if (kind == 0U) {
            const Identity hold = r.read_bool() ? r.safe_int(true) : 0;
            cmd = read_semantic_drop(r, hold);
        } else if (kind == 1U) {
            cmd = read_exact_drop(r);
        } else {
            r.fail();
        }
        require_wire_complete(r);
        return move_.execute_drop(runtime_, records_, cmd, candidate_rng, exec_);
    }
    case skb3::CommandOp::internal_apply_receive: {
        const ReceiveCommand cmd{
            r.safe_int(true),
            r.safe_int(true),
            r.safe_int(true),
            r.safe_int(true),
        };
        require_wire_complete(r);
        return move_.execute_receive(runtime_, records_, cmd, candidate_rng, exec_);
    }
    }
    require_wire_complete(r);
    throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
}

CommandResult Session::dispatch_ui_command(skb3::CommandOp op, Skb3Reader &r, RandomService &candidate_rng) {
    const auto &items = runtime_.items();
    switch (op) {
    case skb3::CommandOp::ui_item_activate: {
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("UI activation requires semantic identity.");
        const Slot owner = items.find(ref.item);
        if (owner == kNoSlot || runtime_.item_uid(owner) != ref.def_uid || items.location(owner) != ref.loc)
            return skb3::ActivationResult::stale;
        const auto &idef = cfg_->item(items.definition_index(owner));
        if (idef.trigger == ItemTrigger::open)
            return skb3::ActivationResult::open_detail;
        const DefIdx ridx = idef.recipes.front();
        const serakki::runtime::undo::Mark mark = runtime_.undo_mark();
        EvalFrame ef{
            runtime_, mark, mark, mark, owner, ref.item, items.location(owner), {idef.uid, idef.idx}
        };
        const DefIdx visible_idx = cfg_->recipe(ridx).visible_idx;
        if (visible_idx != kNoDef && !cond_.evaluate_bound(visible_idx, ef, false).active)
            return skb3::ActivationResult::open_detail;
        auto started = prod_.start(runtime_, records_, owner, ridx, ef);
        if (!started) {
            if (started.error().block == StartBlock::held) throw start_refusal_to_failure(started.error());
            return skb3::ActivationResult::open_detail;
        }
        return skb3::ActivationResult::accepted;
    }
    case skb3::CommandOp::ui_production_start:
    case skb3::CommandOp::ui_production_cancel_job: {
        const bool is_cancel = (op == skb3::CommandOp::ui_production_cancel_job);
        const OriginKind origin = read_origin(r);
        const Identity owner_id = r.safe_int(true);
        const Uid owner_uid = r.uid();
        const BoardLocation owner_loc = r.read_loc();
        Uid recipe_uid = 0;
        Identity job_id = 0;
        if (is_cancel)
            job_id = r.safe_int(true);
        else
            recipe_uid = r.uid();
        require_wire_complete(r);
        check_ui_origin(origin);
        if (origin == OriginKind::tool) bad_msg("UI production command requires UI origin.");
        Slot job_slot = kNoSlot;
        if (is_cancel) {
            job_slot = runtime_.jobs().find(job_id);
            if (job_slot == kNoSlot || items.id(runtime_.jobs()[job_slot].owner_slot) != owner_id) return false;
        }
        const ItemRef ref{owner_id, 0, owner_uid, owner_loc, false};
        const Slot owner = resolve_item_ref(runtime_, ref);
        const DefIdx ridx = is_cancel ? runtime_.jobs()[job_slot].recipe_idx
                                      : cfg_->find_recipe(items.definition_index(owner), recipe_uid);
        if (ridx == kNoDef ||
            !proj_.control_enabled(
                runtime_, owner, ridx, job_slot != kNoSlot ? std::optional{runtime_.jobs()[job_slot].id} : std::nullopt
            )) {
            const Uid unavailable_uid = is_cancel ? cfg_->recipe(ridx).uid : recipe_uid;
            throw Failure(
                WireErrorCode::control_unavailable,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, unavailable_uid}},
                "Line control is unavailable."
            );
        }
        if (is_cancel) {
            cancel_job(job_slot);
            return true;
        }
        return start_line(owner, ridx, false);
    }
    case skb3::CommandOp::ui_interaction_start: {
        const std::uint64_t id = r.safe_int(false);
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("Interaction start requires semantic identity.");
        if (pres_.is_retired(id)) return false;
        if (pres_.interaction()) {
            throw Failure(
                WireErrorCode::interaction_busy,
                {{FailureField::item_id, ref.item}},
                "Another interaction owns the source."
            );
        }
        retire_ui_ = id;
        const Slot owner = items.find(ref.item);
        if (owner == kNoSlot || runtime_.item_uid(owner) != ref.def_uid || items.location(owner) != ref.loc ||
            items.hold(owner) != 0)
            return false;
        const Identity hold = runtime_.hold_item(owner);
        start_ui_ = ActiveInteractionView{
            id, hold, {ref.item, ref.def_uid, ref.loc}, 0, {}, InteractionInvalidation::none
        };
        return true;
    }
    case skb3::CommandOp::ui_interaction_cancel: {
        const std::uint64_t id = r.safe_int(false);
        require_wire_complete(r);
        retire_ui_ = id;
        if (const auto &v = pres_.interaction(); v && v->id == id && v->hold) {
            if (const Slot s = items.find(v->source.id); s != kNoSlot && items.hold(s) == v->hold) {
                runtime_.release_hold(s);
            }
        }
        return std::monostate{};
    }
    case skb3::CommandOp::ui_interaction_execute: {
        const std::uint8_t kind = r.u8();
        DropCommand cmd;
        if (kind == 0U) {
            const std::uint64_t id = r.safe_int(false);
            const auto tgt = read_slot_target(r);
            require_wire_complete(r);
            retire_ui_ = id;
            const auto &v = pres_.interaction();
            if (!v || v->id != id || v->invalidated != InteractionInvalidation::none || !v->hold) {
                throw Failure(WireErrorCode::interaction_retired, "Interaction no longer owns its source.");
            }
            cmd = SemanticDropCommand{v->hold, v->source, tgt.location, tgt.occupant};
        } else if (kind == 1U) {
            const OriginKind origin = read_origin(r);
            cmd = read_semantic_drop(r, 0);
            require_wire_complete(r);
            check_ui_origin(origin);
        } else if (kind == 2U) {
            cmd = read_exact_drop(r);
            require_wire_complete(r);
        } else {
            r.fail();
            require_wire_complete(r);
        }
        return move_.execute_drop(runtime_, records_, cmd, candidate_rng, exec_);
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown UI command.");
    }
}

} // namespace neon
