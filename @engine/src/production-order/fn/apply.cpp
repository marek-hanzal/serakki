#include "production-order/fn/apply.hpp"

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "recipe/fn/find.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"
#include "outcome-plan/schema/order.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/schema/refusal.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_refusal.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "definition/schema/reference.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <vector>
#include <memory>

namespace serakki::production::order {

serakki::outcome::Status apply(
    serakki::session::Session &session,
    serakki::record::Records &records,
    const serakki::outcome::plan::Order &order,
    const serakki::outcome::plan::Plan &plan,
    serakki::condition::Scratch &condition_scratch,
    serakki::production::input::Scratch &inputs
) {
    const auto &items = session.items;
    const auto &config = *session.config;

    if (order.is_self) {
        const auto owner_slot = serakki::item::find(items, order.self_id);
        const auto definition_index = plan.owner_def.index;
        if (owner_slot == slot::kNoSlot || items.definitions[owner_slot] != definition_index) return {};
        const auto recipe_index = serakki::recipe::find(config.recipes, definition_index, order.recipe_uid);
        if (recipe_index == definition::kNoIndex) {
            throw error::make(serakki::error::WireErrorCode::order_reference, "Order recipe missing.");
        }
        const serakki::condition::Context context{
            session, plan.population_mark, plan.self_mark, plan.context_mark, owner_slot, order.self_id, plan.origin,
            {config.items.entries[definition_index].uid, definition_index},
        };
        if (!serakki::production::start(session, records, owner_slot, recipe_index, context, condition_scratch, inputs)) {
            return std::unexpected(serakki::outcome::Refusal{serakki::outcome::OrderRefusal{}, "order-unavailable"});
        }
        return {};
    }

    for (std::uint32_t index = 0; index < order.candidate_count; ++index) {
        const auto &candidate = plan.order_candidates[order.candidate_begin + index];
        const auto owner_slot = serakki::item::find(items, candidate.id);
        if (owner_slot == slot::kNoSlot || items.definitions[owner_slot] != candidate.definition_index) continue;
        const auto recipe_index = serakki::recipe::find(config.recipes, candidate.definition_index, order.recipe_uid);
        if (recipe_index == definition::kNoIndex) continue;

        /*
         * The query captured the producer's cell and population for gates.
         * Its live slot supplies the Job owner and the origin for payment.
         */
        const serakki::condition::Context context{
            session, plan.population_mark, plan.population_mark, plan.population_mark,
            slot::kNoSlot, candidate.id, candidate.location,
            {config.items.entries[candidate.definition_index].uid, candidate.definition_index},
        };
        if (serakki::production::start(session, records, owner_slot, recipe_index, context, condition_scratch, inputs))
            return {};
    }

    return std::unexpected(serakki::outcome::Refusal{serakki::outcome::OrderRefusal{}, "order-unavailable"});
}

}
