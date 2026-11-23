#include "board-view/schema/actor.hpp"
#include "board-view/schema/view.hpp"
#include "projection/projection.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "error/failure.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "production-input/fn/ready.hpp"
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

#include <optional>
#include <string>
#include <vector>

namespace neon {

using serakki::runtime::Runtime;

using serakki::slot::Slot;

namespace {

serakki::condition::Context item_gate_context(Runtime &world, const Config &cfg, Slot owner_slot) {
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

serakki::condition::Result
ProjectionService::eval_recipe_gate(Runtime &world, Slot owner_slot, DefIdx condition_idx, bool explain) {
    if (condition_idx == kNoDef) return {true, 0, {}, false};
    return serakki::condition::evaluate(
        condition_idx, item_gate_context(world, cfg_, owner_slot), condition_scratch_, explain
    );
}

serakki::uid::Uid ProjectionService::material_for(Runtime &world, Slot owner_slot) {
    const auto &item = cfg_.item(world.items().definition_index(owner_slot));
    const auto &artwork = item.artwork;
    for (const auto &alternative : artwork.alternatives) {
        if (serakki::condition::evaluate(
                alternative.condition_idx, item_gate_context(world, cfg_, owner_slot), condition_scratch_
            ).active)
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
    const bool mat_ready = serakki::production::input::ready(world, owner_slot, line, input_scratch_);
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

serakki::board::view::View ProjectionService::build_board(Runtime &world, serakki::identity::Identity space_id) {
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
    serakki::board::view::View out{space_id, sdef.uid, sdef.atmosphere.uid, {}, {}};
    out.actors.reserve(sp.item_count);

    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.items().location(s);
        serakki::board::view::Actor actor{world.items().id(s), world.item_uid(s), 0, loc};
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
        out.atmosphere_uid = cfg_.atmosphere(sp.atmosphere.target_idx).uid;
        if (sp.atmosphere.from_uid != 0) {
            out.transition = serakki::atmosphere::state::AtmosphereTransitionState{
                sp.atmosphere.from_uid, sp.atmosphere.duration_ms, sp.atmosphere.elapsed_ms,
            };
        }
    }
    return out;
}

} // namespace neon
