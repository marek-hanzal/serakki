#include "projection/projection.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "error/failure.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb3_writer.hpp"
#include "skb3-atmosphere-transition/fn/write.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace neon {

using serakki::runtime::Runtime;

using serakki::slot::Slot;

namespace {

EvalFrame item_gate_frame(Runtime &world, const Config &cfg, Slot owner_slot) {
    const DefIdx def_idx = world.items().definition_index(owner_slot);
    const serakki::runtime::undo::Mark mark = world.undo_mark();
    return {
        world,
        mark,
        mark,
        mark,
        owner_slot,
        world.items().id(owner_slot),
        world.items().location(owner_slot),
        {cfg.item(def_idx).uid, def_idx},
    };
}

} // namespace

ConditionResult
ProjectionService::eval_recipe_gate(Runtime &world, Slot owner_slot, DefIdx condition_idx, bool explain) {
    if (condition_idx == kNoDef) return {true, 0, {}, false};
    return cond_.evaluate_bound(condition_idx, item_gate_frame(world, cfg_, owner_slot), explain);
}

serakki::uid::Uid ProjectionService::material_for(Runtime &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.items().definition_index(owner_slot));
    const auto &artwork = item.artwork;
    for (const auto &alternative : artwork.alternatives) {
        if (cond_.evaluate_bound(alternative.condition_idx, item_gate_frame(world, cfg_, owner_slot)).active)
            return alternative.material_uid;
    }
    return artwork.material_uid;
}

bool ProjectionService::shortcut_available(Runtime &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.items().definition_index(owner_slot));
    if (item.trigger == ItemTrigger::open) return false;
    const auto &line = cfg_.recipe(item.recipes.front());
    const auto avail = eval_recipe_gate(world, owner_slot, line.available_idx, false);
    const auto run = eval_recipe_gate(world, owner_slot, line.run_while_idx, false);
    const bool mat_ready = alloc_.ready(world, owner_slot, line);
    const auto vis = eval_recipe_gate(world, owner_slot, line.visible_idx, false);
    return vis.active && avail.active && run.active && world.items().hold(owner_slot) == 0 &&
           world.items().job_slot(owner_slot) == kNoSlot && mat_ready;
}

bool ProjectionService::control_enabled(
    Runtime &world,
    Slot owner_slot,
    DefIdx recipe_idx,
    std::optional<serakki::identity::Identity> job_id
) {
    const auto &item = cfg_.item(world.items().definition_index(owner_slot));
    const ItemUi ui = item.ui;
    if (ui == ItemUi::detail) return false;
    const auto &line = cfg_.recipe(recipe_idx);
    if (line.owner_item != item.idx || (job_id && ui != ItemUi::production) ||
        !eval_recipe_gate(world, owner_slot, line.visible_idx, false).active) {
        return false;
    }
    const Slot jslot = world.items().job_slot(owner_slot);
    if (job_id &&
        (jslot == kNoSlot || world.jobs()[jslot].id != *job_id || world.jobs()[jslot].recipe_idx != recipe_idx)) {
        return false;
    }
    if (world.items().hold(owner_slot) != 0) return false;
    const bool paid = (jslot != kNoSlot && world.jobs()[jslot].recipe_idx == recipe_idx);
    return (paid || eval_recipe_gate(world, owner_slot, line.available_idx, false).active) &&
           eval_recipe_gate(world, owner_slot, line.run_while_idx, false).active;
}

BoardView ProjectionService::build_board(Runtime &world, serakki::identity::Identity space_id) {
    const Slot sp_slot = world.spaces().find(space_id);
    if (sp_slot == kNoSlot) {
        throw Failure(
            WireErrorCode::space_not_found,
            {{FailureField::space, space_id}},
            "Board Space is missing."
        );
    }
    const auto &sp = world.spaces()[sp_slot];
    const auto &sdef = cfg_.space(sp.active_def);
    BoardView out{space_id, sdef.uid, sdef.atmosphere.uid, {}, {}};
    out.actors.reserve(sp.item_count);

    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.items().location(s);
        BoardActorView actor{world.items().id(s), world.item_uid(s), 0, loc};
        if (const Slot jslot = world.items().job_slot(s); jslot != kNoSlot) {
            const auto &jb = world.jobs()[jslot];
            actor.running =
                eval_recipe_gate(world, s, cfg_.recipe(jb.recipe_idx).run_while_idx, false).active && jb.duration_ms > 0;
            if (jb.duration_ms > 0) {
                actor.remaining_ms = world.job_remaining_ms(jslot);
                actor.duration_ms = jb.duration_ms;
            }
        }
        actor.material_uid = material_for(world, s);
        actor.shortcut = shortcut_available(world, s);
        out.actors.push_back(actor);
    }

    if (sp.atmosphere.present) {
        out.atmo_uid = cfg_.atmosphere(sp.atmosphere.target_idx).uid;
        if (sp.atmosphere.from_uid != 0) {
            out.transition = serakki::atmosphere::state::AtmosphereTransitionState{
                sp.atmosphere.from_uid, sp.atmosphere.duration_ms, sp.atmosphere.elapsed_ms,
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
    if (board.transition) serakki::skb3::atmosphere::transition::write(w, *board.transition);
}

} // namespace neon
