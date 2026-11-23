#include "production-control/fn/enabled.hpp"

#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "production/fn/gate.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "recipe/schema/recipe.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/ui.hpp"
#include "item/schema/catalog.hpp"

#include <optional>
#include <vector>

namespace serakki::production::control {

bool enabled(
    serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    neon::DefIdx recipe_index,
    std::optional<serakki::identity::Identity> job_id,
    serakki::condition::Scratch &scratch
) {
    const auto &items = runtime.items();
    const auto &config = runtime.config();
    const auto &item = config.items.entries[items.definition_index(owner_slot)];
    const auto ui = item.ui;
    if (ui == serakki::item::Ui::detail) return false;
    const auto &recipe = config.recipes.entries[recipe_index];
    if (recipe.owner_item != item.idx || (job_id && ui != serakki::item::Ui::production) ||
        !gate(runtime, owner_slot, recipe.visible_idx, scratch).active) {
        return false;
    }
    const auto job_slot = items.job_slot(owner_slot);
    if (job_id &&
        (job_slot == neon::kNoSlot || runtime.jobs().rows[job_slot].id != *job_id ||
         runtime.jobs().rows[job_slot].recipe_idx != recipe_index)) {
        return false;
    }
    if (items.hold(owner_slot) != 0) return false;
    const bool paid = job_slot != neon::kNoSlot && runtime.jobs().rows[job_slot].recipe_idx == recipe_index;
    return (paid || gate(runtime, owner_slot, recipe.available_idx, scratch).active) &&
           gate(runtime, owner_slot, recipe.run_while_idx, scratch).active;
}

}
