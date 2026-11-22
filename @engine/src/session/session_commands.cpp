// long-file: 679 lines; cohesive command router for all 25 SKB3 gameplay, UI, cheat, and Studio commands.
#include "session/session.hpp"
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
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <cstddef>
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

Slot resolve_item_ref(const World &w, const ItemRef &ref) {
    const Slot s = w.find_item(ref.item);
    if (ref.exact) {
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, ref.item}}, "Item missing.");
        if (w.item_rev(s) != ref.rev)
            throw Failure(WireErrorCode::revision_conflict, {{FailureField::entity_id, ref.item}}, "Stale revision.");
        return s;
    }
    if (s == kNoSlot || w.item_uid(s) != ref.def_uid || w.item_loc(s) != ref.loc) {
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
    const Identity id = world_.item_id(item_slot);
    if (world_.item_hold(item_slot) != 0)
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
    const BoardLocation loc = world_.item_loc(item_slot);
    const Uid uid = world_.item_uid(item_slot);
    receipts_.append(DisappearReceipt{id, uid, loc, 0, true});
    auto rep = world_.retire_item_tree(item_slot, cfg_->start().current_space.uid);
    for (const auto &ab : rep.aborted_jobs) {
        if (ab.owner_id == id) {
            receipts_.append(
                WorkReceipt{WorkEventKind::owner_removed, ab.space, ab.job_id, ab.owner_id, ab.owner_uid, ab.recipe_uid}
            );
        }
    }
    if (rep.evacuated_from) {
        receipts_.append(NavReceipt{rep.evacuated_from, rep.evacuated_to, rep.evacuated_def});
    }
    std::optional<std::uint32_t> root_cap;
    for (auto &ci : rep.items) {
        const auto cap = receipts_.store_capture(std::move(ci));
        if (!root_cap) root_cap = cap;
        receipts_.append(RemoveReceipt{cap});
    }
    if (!root_cap) throw std::logic_error("Exact retirement lost its terminal capture.");
    return TerminalResult{*root_cap};
}

JobSnapshot Session::start_line(Slot owner_slot, DefIdx recipe_idx, bool require_visible) {
    const std::size_t mark = world_.undo_mark();
    const DefIdx def_idx = world_.item_def(owner_slot);
    EvalFrame ef{
        world_,
        mark,
        mark,
        mark,
        owner_slot,
        world_.item_id(owner_slot),
        world_.item_loc(owner_slot),
        {cfg_->item(def_idx).uid, def_idx},
    };
    if (require_visible) {
        const DefIdx visible_idx = cfg_->recipe(recipe_idx).visible_idx;
        if (visible_idx != kNoDef && !cond_.evaluate_bound(visible_idx, ef, false).active)
            throw Failure(WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }
    auto started = prod_.start(world_, receipts_, owner_slot, recipe_idx, ef);
    if (!started) throw start_refusal_to_failure(started.error());
    const auto &j = world_.job(*started);
    return {j.id, world_.item_id(owner_slot), cfg_->recipe(j.recipe_idx).uid, j.duration_ms,
            world_.job_remaining_ms(*started)};
}

void Session::cancel_job(Slot job_slot) {
    if (auto res = prod_.cancel(world_, receipts_, job_slot); !res) {
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, res.error()}}, "Item is held.");
    }
}

CommandResult Session::dispatch_command(skb3::CommandOp op, Skb3Reader &r, RandomService &candidate_rng) {
    switch (op) {
    case skb3::CommandOp::ui_item_activate:
    case skb3::CommandOp::ui_production_start:
    case skb3::CommandOp::ui_production_cancel_job:
    case skb3::CommandOp::ui_cheat_remove_item:
    case skb3::CommandOp::ui_interaction_start:
    case skb3::CommandOp::ui_interaction_cancel:
    case skb3::CommandOp::ui_interaction_execute:
        return dispatch_ui_command(op, r, candidate_rng);

    case skb3::CommandOp::session_preferences: {
        const bool simple = r.read_bool();
        const bool cheats = r.read_bool();
        require_wire_complete(r);
        cand_simple_mode_ = simple;
        cand_cheats_ = cheats;
        if (cand_cheats_) world_.set_cheats(true, world_.speed_up());
        return std::monostate{};
    }
    case skb3::CommandOp::game_acknowledge_entry: {
        require_wire_complete(r);
        const bool fresh = !world_.entry_seen();
        world_.set_entry_seen(true);
        return fresh;
    }
    case skb3::CommandOp::cheat_set_speed_up: {
        const bool enabled = r.read_bool();
        require_wire_complete(r);
        world_.set_cheats(world_.cheats_ever_enabled(), enabled);
        return CheatsResult{world_.cheats_ever_enabled(), world_.speed_up()};
    }
    case skb3::CommandOp::cheat_set_world_time: {
        const auto time_of_day_ms = r.safe_int(false);
        require_wire_complete(r);
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "World time requires Cheat mode.");
        const auto t = Clock::admit_integer(time_of_day_ms);
        if (!t) throw Failure(WireErrorCode::invalid_runtime, "World time out of range.");
        world_.set_time(*t);
        return std::monostate{};
    }
    case skb3::CommandOp::game_start: {
        require_wire_complete(r);
        if (world_.current_space() != 0 || world_.item_count() != 0 || world_.space_count() != 0) {
            throw Failure(
                WireErrorCode::runtime_not_empty,
                {{FailureField::item_count, static_cast<std::uint64_t>(world_.item_count())}},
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
            (void)world_.ensure_global_space(sp_ref.idx, &receipts_);
        }
        const Slot home = world_.find_space_addr(0, cfg_->start().current_space.uid);
        if (home == kNoSlot)
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, cfg_->start().current_space.uid}},
                "Home Space was not initialized."
            );
        world_.set_current_space(world_.space(home).id);
        return std::monostate{};
    }
    case skb3::CommandOp::cheat_spawn_item: {
        const Uid uid = r.uid();
        std::optional<BoardLocation> supplied;
        if (r.read_bool()) supplied = r.read_loc();
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_item(uid);
        if (def_idx == kNoDef) {
            throw Failure(
                WireErrorCode::item_not_found,
                {{FailureField::item_uid, uid}},
                "Cheat Item definition is missing."
            );
        }
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "Cheats are disabled.");
        const Identity sp_id = supplied ? supplied->space : world_.current_space();
        const Slot sp_slot = world_.find_space(sp_id);
        if (sp_slot == kNoSlot) {
            std::vector<FailureRef> refs;
            if (sp_id) refs.emplace_back(FailureField::space, sp_id);
            throw Failure(WireErrorCode::space_not_found, std::move(refs), "Space has no active Board.");
        }
        const auto &sdef = cfg_->space(world_.space(sp_slot).active_def);
        const Position anchor = supplied ? *supplied : Position{sdef.width / 2U, sdef.height / 2U};
        auto cells = place_.plan_cells(
            world_, sp_slot, anchor, PlacementKind::drop, 1, kNoSlot, candidate_rng, false
        );
        if (!cells) throw outcome_refusal_to_failure(cells.error());
        const Position pt = (*cells)[0];
        return world_.spawn_item(def_idx, sp_slot, pt.x, pt.y);
    }
    case skb3::CommandOp::interaction_hold: {
        const Identity item = r.safe_int(true);
        const Uid uid = r.uid();
        const BoardLocation loc = r.read_loc();
        require_wire_complete(r);
        const Slot s = world_.find_item(item);
        if (s == kNoSlot || world_.item_uid(s) != uid || world_.item_loc(s) != loc || world_.item_hold(s) != 0)
            return std::optional<HoldResult>{std::nullopt};
        return std::optional<HoldResult>{HoldResult{item, world_.hold_item(s)}};
    }
    case skb3::CommandOp::interaction_release: {
        const Identity id = r.safe_int(true);
        const Identity hold = r.safe_int(true);
        require_wire_complete(r);
        if (const Slot s = world_.find_item(id); s != kNoSlot && world_.item_hold(s) == hold) {
            world_.release_hold(s);
        }
        return std::monostate{};
    }
    case skb3::CommandOp::cheat_remove_item: {
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        if ((origin == OriginKind::tool) != ref.exact)
            bad_msg("Removal reference does not match origin.");
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "Cheats are disabled.");
        const Slot s = resolve_item_ref(world_, ref);
        if (!ref.exact && ref.loc.space != world_.current_space()) {
            throw Failure(
                WireErrorCode::board_item_reference_conflict,
                {{FailureField::item_id, ref.item}},
                "Item is not in active Space."
            );
        }
        return retire_item(s);
    }
    case skb3::CommandOp::studio_show_space: {
        const Identity sp_id = r.safe_int(true);
        require_wire_complete(r);
        if (world_.find_space(sp_id) == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space not initialized.");
        }
        world_.set_current_space(sp_id);
        return std::monostate{};
    }
    case skb3::CommandOp::studio_relocate_item: {
        const Identity id = r.safe_int(true);
        const BoardLocation dst = r.read_loc();
        require_wire_complete(r);
        const Slot s = world_.find_item(id);
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, id}}, "Item does not exist.");
        if (world_.item_hold(s) != 0)
            throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
        Slot anc = world_.find_space(dst.space);
        while (anc != kNoSlot && world_.space(anc).owner_id != 0) {
            const Identity o = world_.space(anc).owner_id;
            if (o == id) {
                throw Failure(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "inventory:self"}},
                    "inventory:self"
                );
            }
            const Slot p = world_.find_item(o);
            if (p == kNoSlot) break;
            anc = world_.item_space_slot(p);
        }
        const Slot dst_sp = world_.find_space(dst.space);
        if (dst_sp == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, dst.space}}, "Space missing.");
        }
        const auto &sdef = cfg_->space(world_.space(dst_sp).active_def);
        const Slot occ = world_.occupant_at(dst_sp, dst.x, dst.y);
        if (!sdef.contains(dst.x, dst.y) || (occ != kNoSlot && occ != s)) {
            throw Failure(WireErrorCode::placement_unavailable, {{FailureField::reason, "board:full"}}, "board:full");
        }
        const BoardLocation prev = world_.item_loc(s);
        const Uid uid = world_.item_uid(s);
        if (prev == dst)
            (void)world_.revise_item(s);
        else
            world_.relocate_item(s, dst_sp, dst.x, dst.y, true);
        receipts_.append(PlaceReceipt{id, uid, prev, dst, id});
        return RelocationResult{id, uid, prev, dst};
    }
    case skb3::CommandOp::studio_reset_space: {
        const Identity sp_id = r.safe_int(true);
        const Uid sp_uid = r.uid();
        require_wire_complete(r);
        const DefIdx def_idx = cfg_->find_space(sp_uid);
        if (def_idx == kNoDef)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, sp_uid}}, "Space def missing.");
        const Slot sp_slot = world_.find_space(sp_id);
        if (sp_slot == kNoSlot)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space missing.");
        world_.reset_space(sp_slot, def_idx, receipts_, cfg_->start().current_space.uid);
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
            (void)resolve_item_ref(world_, ref);
            if (ref.loc.space != world_.current_space()) {
                throw Failure(
                    WireErrorCode::board_item_reference_conflict,
                    {{FailureField::item_id, owner_id}},
                    "Item not in active Space."
                );
            }
        }
        const Slot owner = world_.find_item(owner_id);
        if (owner == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, owner_id}}, "Owner missing.");
        const DefIdx def_idx = world_.item_def(owner);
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
        const Slot js = world_.find_job(job_id);
        if (js == kNoSlot || world_.item_id(world_.job(js).owner_slot) != owner_id) return false;
        cancel_job(js);
        return true;
    }
    case skb3::CommandOp::simulation_advance: {
        const std::uint64_t steps = r.safe_int(false);
        require_wire_complete(r);
        if (steps > 6000) bad_msg("Simulation advancement exceeds 6000 steps.");
        sim_.advance(world_, receipts_, candidate_rng, steps);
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
        return move_.execute_drop(world_, receipts_, cmd, candidate_rng, exec_);
    }
    case skb3::CommandOp::internal_apply_receive: {
        const ReceiveCommand cmd{
            r.safe_int(true),
            r.safe_int(true),
            r.safe_int(true),
            r.safe_int(true),
        };
        require_wire_complete(r);
        return move_.execute_receive(world_, receipts_, cmd, candidate_rng, exec_);
    }
    }
    throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
}

CommandResult Session::dispatch_ui_command(skb3::CommandOp op, Skb3Reader &r, RandomService &candidate_rng) {
    switch (op) {
    case skb3::CommandOp::ui_item_activate: {
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("UI activation requires semantic identity.");
        const Slot owner = world_.find_item(ref.item);
        if (owner == kNoSlot || world_.item_uid(owner) != ref.def_uid || world_.item_loc(owner) != ref.loc)
            return skb3::ActivationResult::stale;
        const auto &idef = cfg_->item(world_.item_def(owner));
        if (idef.trigger == ItemTrigger::open)
            return skb3::ActivationResult::open_detail;
        const DefIdx ridx = idef.recipes.front();
        const std::size_t mark = world_.undo_mark();
        EvalFrame ef{
            world_, mark, mark, mark, owner, ref.item, world_.item_loc(owner), {idef.uid, idef.idx}
        };
        const DefIdx visible_idx = cfg_->recipe(ridx).visible_idx;
        if (visible_idx != kNoDef && !cond_.evaluate_bound(visible_idx, ef, false).active)
            return skb3::ActivationResult::open_detail;
        auto started = prod_.start(world_, receipts_, owner, ridx, ef);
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
            job_slot = world_.find_job(job_id);
            if (job_slot == kNoSlot || world_.item_id(world_.job(job_slot).owner_slot) != owner_id) return false;
        }
        const ItemRef ref{owner_id, 0, owner_uid, owner_loc, false};
        const Slot owner = resolve_item_ref(world_, ref);
        const DefIdx ridx =
            is_cancel ? world_.job(job_slot).recipe_idx : cfg_->find_recipe(world_.item_def(owner), recipe_uid);
        if (ridx == kNoDef ||
            !proj_.control_enabled(
                world_, owner, ridx, job_slot != kNoSlot ? std::optional{world_.job(job_slot).id} : std::nullopt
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
    case skb3::CommandOp::ui_cheat_remove_item: {
        const OriginKind origin = read_origin(r);
        const ItemRef ref = read_item_ref(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (origin == OriginKind::detail_ui || ((origin == OriginKind::tool) != ref.exact))
            bad_msg("Removal reference does not match UI origin.");
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "Cheats are disabled.");
        return retire_item(resolve_item_ref(world_, ref));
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
        const Slot owner = world_.find_item(ref.item);
        if (owner == kNoSlot || world_.item_uid(owner) != ref.def_uid || world_.item_loc(owner) != ref.loc ||
            world_.item_hold(owner) != 0)
            return false;
        const Identity hold = world_.hold_item(owner);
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
            if (const Slot s = world_.find_item(v->source.id); s != kNoSlot && world_.item_hold(s) == v->hold) {
                world_.release_hold(s);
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
        return move_.execute_drop(world_, receipts_, cmd, candidate_rng, exec_);
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown UI command.");
    }
}

} // namespace neon
