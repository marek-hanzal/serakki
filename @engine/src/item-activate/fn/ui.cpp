#include "item-activate/fn/ui.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/schema/failure.hpp"
#include "item-activate/schema/result.hpp"
#include "item-reference/schema/reference.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "item/schema/trigger.hpp"
#include "production/fn/failure.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_block.hpp"
#include "production/schema/start_refusal.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <expected>
#include <memory>
#include <vector>

namespace serakki::item::activate {

    Result ui(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const serakki::slot::Slot owner_slot = serakki::item::find(items, item_reference.item);
        if (owner_slot == slot::kNoSlot ||
            serakki::item::definition_uid(session.items, session.config->items, owner_slot) !=
                item_reference.definition ||
            items.locations[owner_slot] != item_reference.location) {
            return Result::stale;
        }

        const auto &config = *session.config;
        const auto &definition = config.items.entries[items.definitions[owner_slot]];
        if (definition.trigger == Trigger::open) {
            return Result::open_detail;
        }

        const definition::Index recipe_index = definition.recipes.front();
        const auto context = serakki::condition::live(session, owner_slot);
        const definition::Index visible_index = config.recipes.entries[recipe_index].visible_idx;
        if (visible_index != definition::kNoIndex &&
            !serakki::condition::evaluate(visible_index, context, conditions).active) {
            return Result::open_detail;
        }

        const auto started =
            serakki::production::start(session, records, owner_slot, recipe_index, context, conditions, inputs);
        if (started) {
            return Result::accepted;
        }
        if (started.error().block == serakki::production::StartBlock::held) {
            throw serakki::production::failure(started.error());
        }
        return Result::open_detail;
    }

} // namespace serakki::item::activate
