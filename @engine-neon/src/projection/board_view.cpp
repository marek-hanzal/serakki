#include "projection/projection.hpp"
#include "error/failure.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "production/material_allocator.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace neon {

namespace {

template <typename T>
const T &admit(const Compiled<T> &v) {
    if (!v) throw Failure(WireErrorCode::invalid_runtime, v.error().message);
    return *v;
}

} // namespace

ConditionResult
ProjectionService::eval_item_gate(World &world, Slot owner_slot, DefRef cond_ref, bool explain) {
    if (cond_ref.uid == 0) return {true, 0, {}, false};
    const DefIdx def_idx = world.item_def(owner_slot);
    const std::size_t mark = world.undo_mark();
    EvalFrame ef{
        world,
        mark,
        mark,
        mark,
        owner_slot,
        world.item_id(owner_slot),
        world.item_loc(owner_slot),
        {cfg_.item(def_idx).uid, def_idx},
    };
    return cond_.evaluate(cond_ref, ef, explain);
}

DefUid ProjectionService::material_for(World &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    const auto &aw = admit(item.artwork);
    for (const auto &alt : aw.alternatives) {
        if (eval_item_gate(world, owner_slot, alt.condition, false).active) return alt.material_uid;
    }
    return aw.material_uid;
}

bool ProjectionService::shortcut_available(World &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    if (admit(item.trigger) == ItemTrigger::open || item.recipes.size() != 1) return false;
    const auto &line = cfg_.recipe(item.recipes.front());
    const auto avail = eval_item_gate(world, owner_slot, line.available, false);
    const auto run = eval_item_gate(world, owner_slot, line.run_while, false);
    const bool mat_ready = alloc_.ready(world, owner_slot, line);
    const auto vis = eval_item_gate(world, owner_slot, line.visible, false);
    return vis.active && avail.active && run.active && world.item_hold(owner_slot) == 0 &&
           world.item_job_slot(owner_slot) == kNoSlot && mat_ready;
}

bool ProjectionService::control_enabled(
    World &world,
    Slot owner_slot,
    DefIdx recipe_idx,
    std::optional<Identity> job_id
) {
    const auto &item = cfg_.item(world.item_def(owner_slot));
    const ItemUi ui = admit(item.ui);
    if (ui == ItemUi::detail ||
        (ui == ItemUi::action && (item.recipes.size() != 1 || item.recipes.front() != recipe_idx))) {
        return false;
    }
    const auto &line = cfg_.recipe(recipe_idx);
    if (line.owner_item != item.idx || (job_id && ui != ItemUi::production) ||
        !eval_item_gate(world, owner_slot, line.visible, false).active) {
        return false;
    }
    const Slot jslot = world.item_job_slot(owner_slot);
    if (job_id &&
        (jslot == kNoSlot || world.job(jslot).id != *job_id || world.job(jslot).recipe_uid != line.uid)) {
        return false;
    }
    if (world.item_hold(owner_slot) != 0) return false;
    const bool paid = (jslot != kNoSlot && world.job(jslot).recipe_uid == line.uid);
    return (paid || eval_item_gate(world, owner_slot, line.available, false).active) &&
           eval_item_gate(world, owner_slot, line.run_while, false).active;
}

BoardView ProjectionService::build_board(World &world, Identity space_id) {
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
        BoardActorView actor{world.item_id(s), world.item_uid(s), 0, {loc.x, loc.y}, {}, false, false};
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
                eval_item_gate(world, s, cfg_.recipe(ridx).run_while, false).active && jb.duration_ms > 0;
            if (jb.duration_ms > 0) {
                const std::uint64_t rem = world.job_remaining_ms(jslot);
                actor.progress = std::clamp(
                    1.0 - static_cast<double>(rem) / static_cast<double>(jb.duration_ms), 0.0, 1.0
                );
            }
        }
        actor.material_uid = material_for(world, s);
        actor.shortcut = shortcut_available(world, s);
        out.actors.push_back(actor);
    }

    if (sp.atmo.present) {
        out.atmo_uid = cfg_.atmosphere(sp.atmo.target_idx).uid;
        if (sp.atmo.from_uid != 0) {
            out.transition = BoardView::Transition{sp.atmo.elapsed / sp.atmo.duration, sp.atmo.from_uid};
        }
    }
    return out;
}

void ProjectionService::write_board(
    Skb2Writer &w,
    const BoardView &board,
    std::uint64_t epoch,
    const std::optional<BoardNotice> &notice
) {
    w.object(6);
    w.field("boardEpoch", epoch);
    w.field("space", board.space);
    w.field("spaceUid", board.space_uid);
    w.key("navigationNotice");
    if (notice) {
        w.object(notice->destroyed_space_uid ? 5U : 3U);
        w.field("sequence", notice->sequence);
        w.field("reason", notice->destroyed_space_uid ? "destroyed" : "rebuilt");
        if (notice->destroyed_space_uid) w.field("destroyedSpaceUid", notice->destroyed_space_uid);
        w.field("destinationSpaceUid", notice->dest_space_uid);
        if (notice->destroyed_space_uid) w.field("home", notice->home);
    } else {
        w.null_val();
    }
    w.key("actors");
    w.array(board.actors.size());
    for (const auto &a : board.actors) {
        w.array(a.progress ? 8U : 7U);
        w.int_val(a.id);
        w.int_val(a.item_uid);
        w.int_val(a.pos.x);
        w.int_val(a.pos.y);
        w.int_val(a.material_uid);
        w.bool_val(a.running);
        w.bool_val(a.shortcut);
        if (a.progress) w.num_val(*a.progress);
    }
    w.key("environment");
    w.object(board.transition ? 2U : 1U);
    if (board.atmo_uid)
        w.field("atmosphereUid", board.atmo_uid);
    else
        w.field("atmosphereUid", nullptr);
    if (board.transition) {
        w.key("transition");
        w.object(2);
        w.field("progress", board.transition->progress);
        w.field("fromAtmosphereUid", board.transition->from_atmo_uid);
    }
}

} // namespace neon
