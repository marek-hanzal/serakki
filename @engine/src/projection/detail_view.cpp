#include "detail-subject/schema/subject.hpp"
#include "projection/projection.hpp"
#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/types.hpp"
#include "production-input/fn/inspect.hpp"
#include "production-input/schema/availability.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"
#include "detail-view/schema/line.hpp"
#include "detail-view/schema/view.hpp"
#include "detail-view/schema/work.hpp"

#include <algorithm>
#include <utility>
#include <optional>
#include <string>
#include <vector>

namespace neon {

using serakki::runtime::Runtime;

using serakki::identity::Identity;
using serakki::slot::Slot;

serakki::detail::view::Line ProjectionService::build_detail_line(
    Runtime &world,
    const ItemDef &item,
    DefIdx recipe_idx,
    Slot owner_slot,
    std::optional<Slot> active_job_slot
) {
    const auto &line = cfg_.recipe(recipe_idx);
    const bool paid = active_job_slot && world.jobs()[*active_job_slot].recipe_idx == recipe_idx;
    serakki::condition::Result vis{true, 0, {}, false};
    serakki::condition::Result avail{false, 0, {}, false};
    serakki::condition::Result run{false, 0, {}, false};
    std::optional<std::vector<serakki::production::input::Availability>> readiness;

    if (owner_slot != kNoSlot) {
        vis = eval_recipe_gate(world, owner_slot, line.visible_idx, false);
        avail = eval_recipe_gate(world, owner_slot, line.available_idx, true);
        run = eval_recipe_gate(world, owner_slot, line.run_while_idx, true);
        if (vis.active || item.ui != ItemUi::production) {
            readiness = serakki::production::input::inspect(world, owner_slot, line, input_scratch_);
        }
    }

    const bool enabled = (owner_slot != kNoSlot) && (paid || avail.active) && run.active;
    const bool controllable =
        (owner_slot != kNoSlot) && world.items().hold(owner_slot) == 0 && vis.active && enabled;
    const bool mat_ready =
        readiness && std::ranges::all_of(*readiness, &serakki::production::input::Availability::ready);
    const bool play_ready = (owner_slot != kNoSlot) && world.items().hold(owner_slot) == 0 &&
                            vis.active && avail.active && run.active && mat_ready && !active_job_slot;
    const bool can_cancel = controllable && item.ui == ItemUi::production && paid;
    const auto &blocking = (!paid && !avail.active) ? avail : run;

    std::optional<serakki::detail::view::Work> work_info;
    if (vis.active && paid) {
        const auto &jb = world.jobs()[*active_job_slot];
        work_info = serakki::detail::view::Work{jb.id, world.job_remaining_ms(*active_job_slot), jb.duration_ms};
    }

    return {
        line.uid,
        line.runtime_ms,
        line.materials.size(),
        vis.active,
        enabled,
        controllable,
        paid,
        mat_ready,
        play_ready,
        can_cancel,
        work_info,
        std::move(readiness),
        (vis.active && !blocking.active && blocking.has_hint) ? std::optional{blocking} : std::nullopt,
    };
}

std::optional<serakki::detail::view::View>
ProjectionService::build_detail(Runtime &world, const serakki::detail::subject::Subject &subject) {
    const Slot live = subject.removed ? kNoSlot : world.items().find(subject.item_id);
    if (live == kNoSlot && !subject.removed) return std::nullopt;

    const serakki::item::state::ItemState *ret = subject.removed ? &*subject.removed : nullptr;
    const Identity id = live != kNoSlot ? world.items().id(live) : ret->id;
    const serakki::uid::Uid def_uid = live != kNoSlot ? world.item_uid(live) : ret->def_uid;
    const DefIdx def_idx = cfg_.find_item(def_uid);
    if (def_idx == kNoDef) {
        throw Failure(WireErrorCode::item_not_found, {{FailureField::item_uid, def_uid}}, "Detail Item is missing.");
    }
    const auto &item = cfg_.item(def_idx);
    const ItemUi ui = item.ui;
    const bool is_action = ui == ItemUi::action;

    std::optional<Slot> active_job;
    if (live != kNoSlot) {
        if (const Slot js = world.items().job_slot(live); js != kNoSlot) active_job = js;
    }

    std::vector<serakki::detail::view::Line> states;
    if (ui == ItemUi::production || is_action) {
        states.reserve(item.recipes.size());
        for (DefIdx ridx : item.recipes) {
            states.push_back(build_detail_line(world, item, ridx, live, active_job));
        }
    }
    const bool displayed = std::ranges::any_of(states, &serakki::detail::view::Line::visible);
    if (!is_action) {
        std::erase_if(states, [](const serakki::detail::view::Line &s) { return !s.visible; });
        std::ranges::stable_sort(states, [](const serakki::detail::view::Line &a, const serakki::detail::view::Line &b) {
            return a.enabled && !b.enabled;
        });
    }
    const bool can_make = std::ranges::any_of(states, [](const serakki::detail::view::Line &s) {
        return s.visible && s.play_ready;
    });

    return serakki::detail::view::View{
        live, id, def_uid, item.artwork.material_uid, active_job, is_action, displayed, can_make, std::move(states),
    };
}

} // namespace neon
