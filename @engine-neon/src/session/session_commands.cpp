// long-file: 677 lines; cohesive command router for all 25 SKB2 gameplay, UI, cheat, and Studio commands.
#include "session/session.hpp"
#include "error/failure.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/outcome_types.hpp"
#include "production/production.hpp"
#include "projection/projection.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_reader.hpp"
#include "session/presentation.hpp"
#include "simulation/simulation.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <cmath>
#include <initializer_list> // IWYU pragma: keep
#include <stdexcept>
#include <cstddef>
#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace neon {
class Random;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void check_keys(Skb2Val v, std::initializer_list<std::string_view> allowed) {
    if (!v.is_object()) bad_msg("Expected object.");
    for (const auto f : v) {
        if (std::ranges::find(allowed, f.key()) == allowed.end()) bad_msg("Unknown field.");
    }
}

Identity read_int(Skb2Val v, bool positive = false) {
    if (!v.is_number()) bad_msg("Expected integer.");
    const double d = v.as_number();
    if (!std::isfinite(d) || d < (positive ? 1.0 : 0.0) || d > static_cast<double>(kMaxSafeInt) ||
        std::floor(d) != d)
        bad_msg("Integer out of range.");
    return static_cast<Identity>(d);
}

DefUid read_uid(Skb2Val v) {
    const auto n = read_int(v, true);
    if (n > UINT32_MAX) bad_msg("UID out of u32 range.");
    return static_cast<DefUid>(n);
}

BoardLoc read_loc(Skb2Val v) {
    check_keys(v, {"space", "position"});
    const Skb2Val pos = v.at("position");
    check_keys(pos, {"x", "y"});
    return {read_int(v.at("space"), true), read_int(pos.at("x")), read_int(pos.at("y"))};
}

void check_origin(Skb2Val v) {
    check_keys(v, {"kind"});
    const auto k = v.at("kind").as_string();
    if (k != "tool" && k != "board") bad_msg("Invalid origin kind.");
}

std::string_view read_ui_origin(Skb2Val v) {
    const auto k = v.at("kind").as_string();
    if (k == "tool") {
        check_keys(v, {"kind"});
    } else if (k == "board") {
        check_keys(v, {"kind", "boardEpoch"});
        (void)read_int(v.at("boardEpoch"));
    } else if (k == "detail") {
        check_keys(v, {"kind", "watchId"});
        (void)read_int(v.at("watchId"));
    } else {
        bad_msg("Unknown UI origin kind.");
    }
    return k;
}

struct ItemRef {
    Identity item = 0;
    Identity rev = 0;
    DefUid def_uid = 0;
    BoardLoc loc{};
    bool exact = false;
};

ItemRef read_item_ref(Skb2Val v) {
    ItemRef r{};
    r.exact = v.contains("revision");
    if (r.exact) {
        check_keys(v, {"itemId", "revision"});
        r.item = read_int(v.at("itemId"), true);
        r.rev = read_int(v.at("revision"), true);
    } else {
        check_keys(v, {"itemId", "itemUid", "location"});
        r.item = read_int(v.at("itemId"), true);
        r.def_uid = read_uid(v.at("itemUid"));
        r.loc = read_loc(v.at("location"));
    }
    return r;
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

InteractionTargetView read_ui_target(Skb2Val v) {
    check_keys(v, {"kind", "location", "occupant"});
    if (v.at("kind").as_string() != "slot") bad_msg("Target kind must be slot.");
    InteractionTargetView out{read_loc(v.at("location")), {}};
    const Skb2Val occ = v.at("occupant");
    if (!occ.is_null()) {
        check_keys(occ, {"itemId", "itemUid"});
        out.occupant = SemanticDropOccupant{read_int(occ.at("itemId"), true), read_uid(occ.at("itemUid"))};
    }
    return out;
}

SemanticDropCommand read_semantic_drop(Skb2Val actor, Skb2Val target, Identity hold) {
    check_keys(actor, {"itemId", "itemUid", "location"});
    const auto tgt = read_ui_target(target);
    return SemanticDropCommand{
        hold,
        {read_int(actor.at("itemId"), true), read_uid(actor.at("itemUid")), read_loc(actor.at("location"))},
        tgt.location,
        tgt.occupant,
    };
}

DropCommand read_drop_cmd(Skb2Val src) {
    check_keys(src, {"kind", "itemHoldId", "source", "target"});
    const auto tag = src.at("kind").as_string();
    const Skb2Val target = src.at("target");
    Identity hold = 0;
    if (const auto h = src.find("itemHoldId")) hold = read_int(*h, true);
    if (tag == "semantic") return read_semantic_drop(src.at("source"), target, hold);
    if (tag == "exact") {
        check_keys(target, {"kind", "location", "occupant"});
        if (target.at("kind").as_string() != "slot") bad_msg("Drop target kind must be slot.");
        const Skb2Val actor = src.at("source");
        check_keys(actor, {"itemId", "revision", "location"});
        ExactDropCommand cmd{
            hold,
            {read_int(actor.at("itemId"), true), read_int(actor.at("revision"), true), read_loc(actor.at("location"))},
            read_loc(target.at("location")),
            {},
        };
        const Skb2Val occ = target.at("occupant");
        if (!occ.is_null()) {
            check_keys(occ, {"itemId", "revision"});
            cmd.occupant = ExactDropOccupant{read_int(occ.at("itemId"), true), read_int(occ.at("revision"), true)};
        }
        return cmd;
    }
    bad_msg("Invalid drop kind.");
}

ReceiveCommand read_receive_cmd(Skb2Val v) {
    check_keys(v, {"sourceItemId", "sourceRevision", "targetItemId", "targetRevision"});
    return {
        read_int(v.at("sourceItemId"), true),
        read_int(v.at("sourceRevision"), true),
        read_int(v.at("targetItemId"), true),
        read_int(v.at("targetRevision"), true),
    };
}

} // namespace

TerminalResult Session::retire_item(Slot item_slot) {
    const Identity id = world_.item_id(item_slot);
    if (world_.item_hold(item_slot) != 0)
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
    const BoardLoc loc = world_.item_loc(item_slot);
    const DefUid uid = world_.item_uid(item_slot);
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
        const DefRef vis = cfg_->recipe(recipe_idx).visible;
        if (vis.uid != 0 && !cond_.evaluate(vis, ef, false).active)
            throw Failure(WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }
    auto started = prod_.start(world_, receipts_, owner_slot, recipe_idx, ef);
    if (!started) throw start_refusal_to_failure(started.error());
    const auto &j = world_.job(*started);
    return {j.id, j.owner_id, j.recipe_uid, j.duration_ms, world_.job_remaining_ms(*started)};
}

void Session::cancel_job(Slot job_slot) {
    if (auto res = prod_.cancel(world_, receipts_, job_slot); !res) {
        throw Failure(WireErrorCode::item_held, {{FailureField::item_id, res.error()}}, "Item is held.");
    }
}

CommandResult Session::dispatch_command(skb2::CommandOp op, Skb2Val payload, Random &candidate_rng) {
    switch (op) {
    case skb2::CommandOp::ui_item_activate:
    case skb2::CommandOp::ui_production_start:
    case skb2::CommandOp::ui_production_cancel_job:
    case skb2::CommandOp::ui_cheat_remove_item:
    case skb2::CommandOp::ui_interaction_start:
    case skb2::CommandOp::ui_interaction_cancel:
    case skb2::CommandOp::ui_interaction_execute:
        return dispatch_ui_command(op, payload, candidate_rng);

    case skb2::CommandOp::session_preferences: {
        check_keys(payload, {"simpleMode", "cheats"});
        cand_simple_mode_ = payload.at("simpleMode").as_bool();
        cand_cheats_ = payload.at("cheats").as_bool();
        if (cand_cheats_) world_.set_cheats(true, world_.speed_up());
        return std::monostate{};
    }
    case skb2::CommandOp::game_acknowledge_entry: {
        check_keys(payload, {});
        const bool fresh = !world_.entry_seen();
        world_.set_entry_seen(true);
        return fresh;
    }
    case skb2::CommandOp::cheat_set_speed_up: {
        check_keys(payload, {"enabled"});
        world_.set_cheats(world_.cheats_ever_enabled(), payload.at("enabled").as_bool());
        return CheatsResult{world_.cheats_ever_enabled(), world_.speed_up()};
    }
    case skb2::CommandOp::cheat_set_world_time: {
        check_keys(payload, {"time"});
        const double mins = payload.at("time").as_number();
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "World time requires Cheat mode.");
        const auto t = Clock::admit(mins);
        if (!t) throw Failure(WireErrorCode::invalid_runtime, "World time out of range.");
        world_.set_time(*t);
        return std::monostate{};
    }
    case skb2::CommandOp::game_start: {
        check_keys(payload, {});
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
    case skb2::CommandOp::cheat_spawn_item: {
        check_keys(payload, {"itemUid", "origin"});
        const DefUid uid = read_uid(payload.at("itemUid"));
        std::optional<BoardLoc> supplied;
        if (const auto f = payload.find("origin"); f && !f->is_null()) supplied = read_loc(*f);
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
        const GridPos anchor = supplied ? GridPos{supplied->x, supplied->y} : GridPos{sdef.width / 2U, sdef.height / 2U};
        auto cells = place_.plan_cells(
            world_, sp_slot, anchor, PlacementKind::drop, 1, kNoSlot, candidate_rng, false
        );
        if (!cells) throw outcome_refusal_to_failure(cells.error());
        const GridPos pt = (*cells)[0];
        return world_.spawn_item(def_idx, sp_slot, pt.x, pt.y);
    }
    case skb2::CommandOp::interaction_hold: {
        const auto ref = read_item_ref(payload);
        if (ref.exact) bad_msg("Hold requires Board reference.");
        const Slot s = world_.find_item(ref.item);
        if (s == kNoSlot || world_.item_uid(s) != ref.def_uid || world_.item_loc(s) != ref.loc ||
            world_.item_hold(s) != 0)
            return std::monostate{};
        return HoldResult{ref.item, world_.hold_item(s)};
    }
    case skb2::CommandOp::interaction_release: {
        check_keys(payload, {"itemId", "holdId"});
        const Identity id = read_int(payload.at("itemId"), true);
        const Identity hold = read_int(payload.at("holdId"), true);
        if (const Slot s = world_.find_item(id); s != kNoSlot && world_.item_hold(s) == hold) {
            world_.release_hold(s);
        }
        return std::monostate{};
    }
    case skb2::CommandOp::cheat_remove_item: {
        check_keys(payload, {"origin", "item"});
        const Skb2Val orig = payload.at("origin");
        check_origin(orig);
        const auto ref = read_item_ref(payload.at("item"));
        if ((orig.at("kind").as_string() == "tool") != ref.exact)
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
    case skb2::CommandOp::studio_show_space: {
        check_keys(payload, {"space"});
        const Identity sp_id = read_int(payload.at("space"), true);
        if (world_.find_space(sp_id) == kNoSlot) {
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space not initialized.");
        }
        world_.set_current_space(sp_id);
        return std::monostate{};
    }
    case skb2::CommandOp::studio_relocate_item: {
        check_keys(payload, {"itemId", "location"});
        const Identity id = read_int(payload.at("itemId"), true);
        const BoardLoc dst = read_loc(payload.at("location"));
        const Slot s = world_.find_item(id);
        if (s == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, id}}, "Item does not exist.");
        if (world_.item_hold(s) != 0)
            throw Failure(WireErrorCode::item_held, {{FailureField::item_id, id}}, "Item is held.");
        // Check self-inventory containment.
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
        const BoardLoc prev = world_.item_loc(s);
        const DefUid uid = world_.item_uid(s);
        if (prev == dst)
            (void)world_.revise_item(s);
        else
            world_.relocate_item(s, dst_sp, dst.x, dst.y, true);
        receipts_.append(PlaceReceipt{id, uid, prev, dst, id});
        return RelocationResult{id, uid, prev, dst};
    }
    case skb2::CommandOp::studio_reset_space: {
        check_keys(payload, {"space", "spaceUid"});
        const Identity sp_id = read_int(payload.at("space"), true);
        const DefUid sp_uid = read_uid(payload.at("spaceUid"));
        const DefIdx def_idx = cfg_->find_space(sp_uid);
        if (def_idx == kNoDef)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, sp_uid}}, "Space def missing.");
        const Slot sp_slot = world_.find_space(sp_id);
        if (sp_slot == kNoSlot)
            throw Failure(WireErrorCode::space_not_found, {{FailureField::space, sp_id}}, "Space missing.");
        world_.reset_space(sp_slot, def_idx, receipts_, cfg_->start().current_space.uid);
        return std::monostate{};
    }
    case skb2::CommandOp::production_start:
    case skb2::CommandOp::item_activate: {
        const bool is_act = (op == skb2::CommandOp::item_activate);
        if (is_act)
            check_keys(payload, {"origin", "item"});
        else
            check_keys(payload, {"origin", "ownerItemId", "productionUid"});
        check_origin(payload.at("origin"));
        Identity owner_id = 0;
        DefUid recipe_uid = 0;
        if (is_act) {
            const auto ref = read_item_ref(payload.at("item"));
            if (ref.exact) bad_msg("Activation requires Board reference.");
            owner_id = ref.item;
            (void)resolve_item_ref(world_, ref);
            if (ref.loc.space != world_.current_space()) {
                throw Failure(
                    WireErrorCode::board_item_reference_conflict,
                    {{FailureField::item_id, owner_id}},
                    "Item not in active Space."
                );
            }
        } else {
            owner_id = read_int(payload.at("ownerItemId"), true);
            recipe_uid = read_uid(payload.at("productionUid"));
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
    case skb2::CommandOp::production_cancel_job: {
        check_keys(payload, {"origin", "ownerItemId", "jobId"});
        check_origin(payload.at("origin"));
        const Identity owner_id = read_int(payload.at("ownerItemId"), true);
        const Identity job_id = read_int(payload.at("jobId"), true);
        const Slot js = world_.find_job(job_id);
        if (js == kNoSlot || world_.job(js).owner_id != owner_id) return false;
        cancel_job(js);
        return true;
    }
    case skb2::CommandOp::simulation_advance: {
        check_keys(payload, {"steps"});
        const std::uint64_t steps = read_int(payload.at("steps"));
        if (steps > 6000) bad_msg("Simulation advancement exceeds 6000 steps.");
        sim_.advance(world_, receipts_, candidate_rng, steps);
        return AdvanceResult{steps, steps * kStepMs};
    }
    case skb2::CommandOp::interaction_drop: {
        const auto cmd = read_drop_cmd(payload);
        return move_.execute_drop(world_, receipts_, cmd, candidate_rng, exec_);
    }
    case skb2::CommandOp::internal_apply_receive: {
        const auto cmd = read_receive_cmd(payload);
        return move_.execute_receive(world_, receipts_, cmd, candidate_rng, exec_);
    }
    }
    throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
}

CommandResult Session::dispatch_ui_command(skb2::CommandOp op, Skb2Val payload, Random &candidate_rng) {
    switch (op) {
    case skb2::CommandOp::ui_item_activate: {
        check_keys(payload, {"origin", "item"});
        (void)read_ui_origin(payload.at("origin"));
        const auto ref = read_item_ref(payload.at("item"));
        if (ref.exact) bad_msg("UI activation requires semantic identity.");
        const Slot owner = world_.find_item(ref.item);
        if (owner == kNoSlot || world_.item_uid(owner) != ref.def_uid || world_.item_loc(owner) != ref.loc)
            return skb2::ActivationResult::stale;
        const auto &idef = cfg_->item(world_.item_def(owner));
        if (!idef.trigger) throw Failure(WireErrorCode::invalid_runtime, idef.trigger.error().message);
        if (*idef.trigger == ItemTrigger::open || idef.recipes.size() != 1)
            return skb2::ActivationResult::open_detail;
        const DefIdx ridx = idef.recipes.front();
        const std::size_t mark = world_.undo_mark();
        EvalFrame ef{
            world_, mark, mark, mark, owner, ref.item, world_.item_loc(owner), {idef.uid, idef.idx}
        };
        const DefRef vis = cfg_->recipe(ridx).visible;
        if (vis.uid != 0 && !cond_.evaluate(vis, ef, false).active)
            return skb2::ActivationResult::open_detail;
        auto started = prod_.start(world_, receipts_, owner, ridx, ef);
        if (!started) {
            if (started.error().block == StartBlock::held) throw start_refusal_to_failure(started.error());
            return skb2::ActivationResult::open_detail;
        }
        return skb2::ActivationResult::accepted;
    }
    case skb2::CommandOp::ui_production_start:
    case skb2::CommandOp::ui_production_cancel_job: {
        const bool is_cancel = (op == skb2::CommandOp::ui_production_cancel_job);
        if (is_cancel)
            check_keys(payload, {"origin", "ownerItemId", "ownerIdentity", "jobId"});
        else
            check_keys(payload, {"origin", "ownerItemId", "ownerIdentity", "productionUid"});
        if (read_ui_origin(payload.at("origin")) == "tool")
            bad_msg("UI production command requires UI origin.");
        const Identity owner_id = read_int(payload.at("ownerItemId"), true);
        DefUid recipe_uid = 0;
        Slot job_slot = kNoSlot;
        if (is_cancel) {
            const Identity job_id = read_int(payload.at("jobId"), true);
            job_slot = world_.find_job(job_id);
            if (job_slot == kNoSlot || world_.job(job_slot).owner_id != owner_id) return false;
            recipe_uid = world_.job(job_slot).recipe_uid;
        } else {
            recipe_uid = read_uid(payload.at("productionUid"));
        }
        const Skb2Val ident = payload.at("ownerIdentity");
        check_keys(ident, {"itemUid", "location"});
        const ItemRef ref{owner_id, 0, read_uid(ident.at("itemUid")), read_loc(ident.at("location")), false};
        const Slot owner = resolve_item_ref(world_, ref);
        const DefIdx ridx = cfg_->find_recipe(world_.item_def(owner), recipe_uid);
        if (ridx == kNoDef ||
            !proj_.control_enabled(
                world_, owner, ridx, job_slot != kNoSlot ? std::optional{world_.job(job_slot).id} : std::nullopt
            )) {
            throw Failure(
                WireErrorCode::control_unavailable,
                {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe_uid}},
                "Line control is unavailable."
            );
        }
        if (is_cancel) {
            cancel_job(job_slot);
            return true;
        }
        return start_line(owner, ridx, false);
    }
    case skb2::CommandOp::ui_cheat_remove_item: {
        check_keys(payload, {"origin", "item"});
        const auto kind = read_ui_origin(payload.at("origin"));
        const auto ref = read_item_ref(payload.at("item"));
        if (kind == "detail" || ((kind == "tool") != ref.exact))
            bad_msg("Removal reference does not match UI origin.");
        if (!cheats_) throw Failure(WireErrorCode::cheat_mode_disabled, "Cheats are disabled.");
        return retire_item(resolve_item_ref(world_, ref));
    }
    case skb2::CommandOp::ui_interaction_start: {
        check_keys(payload, {"interactionId", "origin", "source"});
        (void)read_ui_origin(payload.at("origin"));
        const std::uint64_t id = read_int(payload.at("interactionId"));
        const auto ref = read_item_ref(payload.at("source"));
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
    case skb2::CommandOp::ui_interaction_cancel: {
        check_keys(payload, {"interactionId"});
        const std::uint64_t id = read_int(payload.at("interactionId"));
        retire_ui_ = id;
        if (const auto &v = pres_.interaction(); v && v->id == id && v->hold) {
            if (const Slot s = world_.find_item(v->source.id); s != kNoSlot && world_.item_hold(s) == v->hold) {
                world_.release_hold(s);
            }
        }
        return std::monostate{};
    }
    case skb2::CommandOp::ui_interaction_execute: {
        const auto kind = payload.at("kind").as_string();
        DropCommand cmd;
        if (kind == "active") {
            check_keys(payload, {"kind", "interactionId", "target"});
            const std::uint64_t id = read_int(payload.at("interactionId"));
            retire_ui_ = id;
            const auto &v = pres_.interaction();
            if (!v || v->id != id || v->invalidated != InteractionInvalidation::none || !v->hold) {
                throw Failure(WireErrorCode::interaction_retired, "Interaction no longer owns its source.");
            }
            const auto tgt = read_ui_target(payload.at("target"));
            cmd = SemanticDropCommand{v->hold, v->source, tgt.location, tgt.occupant};
        } else if (kind == "semantic") {
            check_keys(payload, {"kind", "origin", "source", "target"});
            (void)read_ui_origin(payload.at("origin"));
            cmd = read_semantic_drop(payload.at("source"), payload.at("target"), 0);
        } else if (kind == "exact") {
            cmd = read_drop_cmd(payload);
        } else {
            bad_msg("Unknown interaction execution kind.");
        }
        return move_.execute_drop(world_, receipts_, cmd, candidate_rng, exec_);
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown UI command.");
    }
}

} // namespace neon
