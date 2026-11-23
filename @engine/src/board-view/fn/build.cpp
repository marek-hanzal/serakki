#include "board-view/fn/build.hpp"

#include "artwork/fn/material.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "board-view/schema/actor.hpp"
#include "board-view/schema/view.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "production-input/fn/ready.hpp"
#include "production/fn/gate.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "recipe/schema/recipe.hpp"
#include "definition/schema/def_ref.hpp"
#include "space/schema/definition.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/trigger.hpp"
#include "item/schema/catalog.hpp"
#include "space/schema/catalog.hpp"

#include <optional>
#include <string>
#include <vector>

namespace serakki::board::view {

using serakki::identity::Identity;
using serakki::runtime::Runtime;
using serakki::slot::Slot;

namespace {

/*
 * Shows a shortcut when the triggered Recipe can start on this Item. Open
 * triggers expose Detail, while a paid or held Item has no start shortcut.
 */
bool shortcut(
    Runtime &runtime,
    Slot item_slot,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
) {
    const auto &items = runtime.items();
    const auto &config = runtime.config();
    const auto &item = config.items.entries[items.definition_index(item_slot)];
    if (item.trigger == serakki::item::Trigger::open) return false;
    const auto &recipe = config.recipes.entries[item.recipes.front()];
    const auto available = serakki::production::gate(runtime, item_slot, recipe.available_idx, conditions);
    const auto run_while = serakki::production::gate(runtime, item_slot, recipe.run_while_idx, conditions);
    const bool materials_ready = serakki::production::input::ready(runtime, item_slot, recipe, inputs);
    const auto visible = serakki::production::gate(runtime, item_slot, recipe.visible_idx, conditions);
    return visible.active && available.active && run_while.active && items.hold(item_slot) == 0 &&
           items.job_slot(item_slot) == neon::kNoSlot && materials_ready;
}

}

View build(
    Runtime &runtime, Identity space_id, serakki::condition::Scratch &conditions, serakki::production::input::Scratch &inputs
) {
    const auto &spaces = runtime.spaces();
    const Slot space_slot = serakki::space::find(spaces, space_id);
    if (space_slot == neon::kNoSlot) {
        throw neon::Failure(
            neon::WireErrorCode::space_not_found,
            {{neon::FailureField::space, space_id}},
            "Board Space is missing."
        );
    }
    const auto &items = runtime.items();
    const auto &config = runtime.config();
    const auto &space = spaces.rows[space_slot];
    const auto &definition = config.spaces.entries[space.active_def];
    View view{space_id, definition.uid, definition.atmosphere.uid, {}, {}};
    view.actors.reserve(space.item_count);

    for (Slot item_slot = space.item_head; item_slot != neon::kNoSlot; item_slot = runtime.next_space_item(item_slot)) {
        Actor actor{items.id(item_slot), runtime.item_uid(item_slot), 0, items.location(item_slot)};
        if (const Slot job_slot = items.job_slot(item_slot); job_slot != neon::kNoSlot) {
            const auto &job = runtime.jobs().rows[job_slot];
            actor.running = serakki::production::gate(
                runtime, item_slot, config.recipes.entries[job.recipe_idx].run_while_idx, conditions
            ).active && job.duration_ms > 0;
            if (job.duration_ms > 0) {
                actor.remaining_ms = runtime.job_remaining_ms(job_slot);
                actor.duration_ms = job.duration_ms;
            }
        }
        actor.material_uid = serakki::artwork::material(runtime, item_slot, conditions);
        actor.shortcut = shortcut(runtime, item_slot, conditions, inputs);
        view.actors.push_back(actor);
    }

    if (space.atmosphere.present) {
        view.atmosphere_uid = config.atmospheres.entries[space.atmosphere.target_idx].uid;
        if (space.atmosphere.from_uid != 0) {
            view.transition = serakki::atmosphere::state::AtmosphereTransitionState{
                space.atmosphere.from_uid, space.atmosphere.duration_ms, space.atmosphere.elapsed_ms,
            };
        }
    }
    return view;
}

}
