#include "production-control/fn/enabled.hpp"

#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "item/schema/ui.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/schema/jobs.hpp"
#include "production/fn/gate.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <optional>
#include <vector>

namespace serakki::production::control {

    bool enabled(
        serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_index,
        std::optional<serakki::identity::Identity> job_id,
        serakki::condition::Scratch &scratch
    ) {
        const auto &items = session.items;
        const auto &config = *session.config;
        const auto &item = config.items.entries[items.definitions[owner_slot]];
        const auto ui = item.ui;
        if (ui == serakki::item::Ui::detail) {
            return false;
        }
        const auto &recipe = config.recipes.entries[recipe_index];
        if (recipe.owner_item != item.index || (job_id && ui != serakki::item::Ui::production) ||
            !gate(session, owner_slot, recipe.visible_idx, scratch).active) {
            return false;
        }
        const auto job_slot = items.job_slots[owner_slot];
        if (job_id && (job_slot == slot::kNoSlot || session.jobs.rows[job_slot].id != *job_id ||
                       session.jobs.rows[job_slot].recipe_idx != recipe_index)) {
            return false;
        }
        if (items.holds[owner_slot] != 0) {
            return false;
        }
        const bool paid = job_slot != slot::kNoSlot && session.jobs.rows[job_slot].recipe_idx == recipe_index;
        return (paid || gate(session, owner_slot, recipe.available_idx, scratch).active) &&
               gate(session, owner_slot, recipe.run_while_idx, scratch).active;
    }

} // namespace serakki::production::control
