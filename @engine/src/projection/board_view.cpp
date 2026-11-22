#include "projection/projection.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "error/failure.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb3_writer.hpp"
#include "protocol/world_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace neon {

using serakki::slot::Slot;

namespace {

template <typename T>
const T &admit(const Compiled<T> &v) {
    if (!v) throw Failure(WireErrorCode::invalid_runtime, v.error().message);
    return *v;
}

EvalFrame item_gate_frame(World &world, const Config &cfg, Slot owner_slot) {
    const DefIdx def_idx = world.item_def(owner_slot);
    const std::size_t mark = world.undo_mark();
    return {
        world,
        mark,
        mark,
        mark,
        owner_slot,
        world.item_id(owner_slot),
        world.item_loc(owner_slot),
        {cfg.item(def_idx).uid, def_idx},
    };
}

} // namespace

ConditionResult
ProjectionService::eval_recipe_gate(World &world, Slot owner_slot, DefIdx condition_idx, bool explain) {
    if (condition_idx == kNoDef) return {true, 0, {}, false};
    return cond_.evaluate_bound(condition_idx, item_gate_frame(world, cfg_, owner_slot), explain);
}

serakki::uid::Uid ProjectionService::material_for(World &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    const auto &aw = admit(item.artwork);
    for (const auto &alt : aw.alternatives) {
        if (cond_.evaluate(alt.condition, item_gate_frame(world, cfg_, owner_slot)).active)
            return alt.material_uid;
    }
    return aw.material_uid;
}

bool ProjectionService::shortcut_available(World &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    if (admit(item.trigger) == ItemTrigger::open || item.recipes.size() != 1) return false;
    const auto &line = cfg_.recipe(item.recipes.front());
    const auto avail = eval_recipe_gate(world, owner_slot, line.available_idx, false);
    const auto run = eval_recipe_gate(world, owner_slot, line.run_while_idx, false);
    const bool mat_ready = alloc_.ready(world, owner_slot, line);
    const auto vis = eval_recipe_gate(world, owner_slot, line.visible_idx, false);
    return vis.active && avail.active && run.active && world.item_hold(owner_slot) == 0 &&
           world.item_job_slot(owner_slot) == kNoSlot && mat_ready;
}

bool ProjectionService::control_enabled(
    World &world,
    Slot owner_slot,
    DefIdx recipe_idx,
    std::optional<serakki::identity::Identity> job_id
) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    const ItemUi ui = admit(item.ui);
    if (ui == ItemUi::detail ||
        (ui == ItemUi::action && (item.recipes.size() != 1 || item.recipes.front() != recipe_idx))) {
        return false;
    }
    const auto &line = cfg_.recipe(recipe_idx);
    if (line.owner_item != item.idx || (job_id && ui != ItemUi::production) ||
        !eval_recipe_gate(world, owner_slot, line.visible_idx, false).active) {
        return false;
    }
    const Slot jslot = world.item_job_slot(owner_slot);
    if (job_id &&
        (jslot == kNoSlot || world.job(jslot).id != *job_id || world.job(jslot).recipe_uid != line.uid)) {
        return false;
    }
    if (world.item_hold(owner_slot) != 0) return false;
    const bool paid = (jslot != kNoSlot && world.job(jslot).recipe_uid == line.uid);
    return (paid || eval_recipe_gate(world, owner_slot, line.available_idx, false).active) &&
           eval_recipe_gate(world, owner_slot, line.run_while_idx, false).active;
}

BoardView ProjectionService::build_board(World &world, serakki::identity::Identity space_id) {
    const Slot sp_slot = world.find_space(space_id);
    if (sp_slot == kNoSlot) {
        throw Failure(
            WireErrorCode::space_not_found,
            {{FailureField::space, space_id}},
            "Board Space is missing."
        );
    }
    const auto &sp = world.space(sp_slot);
    const auto &sdef = cfg_.space(sp.active_def);
    BoardView out{space_id, sdef.uid, sdef.atmosphere.uid, {}, {}};
    out.actors.reserve(sp.item_count);

    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.item_loc(s);
        BoardActorView actor{world.item_id(s), world.item_uid(s), 0, loc};
        if (const Slot jslot = world.item_job_slot(s); jslot != kNoSlot) {
            const auto &jb = world.job(jslot);
            const DefIdx ridx = cfg_.find_recipe(world.item_def(s), jb.recipe_uid);
            if (ridx == kNoDef) {
                throw Failure(
                    WireErrorCode::production_line_not_found,
                    {{FailureField::item_id, actor.id}, {FailureField::production_uid, jb.recipe_uid}},
                    "Live Job recipe is missing."
                );
            }
            actor.running =
                eval_recipe_gate(world, s, cfg_.recipe(ridx).run_while_idx, false).active && jb.duration_ms > 0;
            if (jb.duration_ms > 0) {
                actor.remaining_ms = world.job_remaining_ms(jslot);
                actor.duration_ms = jb.duration_ms;
            }
        }
        actor.material_uid = material_for(world, s);
        actor.shortcut = shortcut_available(world, s);
        out.actors.push_back(actor);
    }

    if (sp.atmo.present) {
        out.atmo_uid = cfg_.atmosphere(sp.atmo.target_idx).uid;
        if (sp.atmo.from_uid != 0) {
            out.transition = serakki::atmosphere::state::AtmosphereTransitionState{
                sp.atmo.from_uid, sp.atmo.duration_ms, sp.atmo.elapsed_ms,
            };
        }
    }
    return out;
}

void ProjectionService::write_board(
    Skb3Writer &w,
    const BoardView &board,
    std::uint64_t epoch,
    const std::optional<BoardNotice> &notice
) {
    w.varint(epoch);
    w.varint(board.space);
    w.varint(board.space_uid);
    w.bool_val(notice.has_value());
    if (notice) {
        w.varint(notice->sequence);
        const bool destroyed = notice->destroyed_space_uid != 0;
        w.bool_val(destroyed);
        if (destroyed) w.varint(notice->destroyed_space_uid);
        w.varint(notice->dest_space_uid);
        if (destroyed) w.bool_val(notice->home);
    }
    w.varint(board.actors.size());
    for (const auto &a : board.actors) {
        w.varint(a.id);
        w.varint(a.item_uid);
        w.varint(a.pos.x);
        w.varint(a.pos.y);
        w.varint(a.material_uid);
        const bool has_job_progress = a.duration_ms > 0;
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (a.running ? 1U : 0U) | (a.shortcut ? 2U : 0U) | (has_job_progress ? 4U : 0U)
        );
        w.u8(flags);
        if (has_job_progress) {
            w.varint(a.remaining_ms);
            w.varint(a.duration_ms);
        }
    }
    w.bool_val(board.atmo_uid != 0);
    if (board.atmo_uid != 0) w.varint(board.atmo_uid);
    w.bool_val(board.transition.has_value());
    if (board.transition) write_atmosphere_transition(w, *board.transition);
}

} // namespace neon
