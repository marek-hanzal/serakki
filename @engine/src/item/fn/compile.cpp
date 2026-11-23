#include "item/fn/compile.hpp"

#include "artwork/fn/compile.hpp"
#include "artwork/schema/definition.hpp"
#include "config/schema/config.hpp"
#include "config/schema/builder.hpp"
#include "contact/fn/compile.hpp"
#include "contact/schema/rule.hpp"
#include "counter/fn/compile.hpp"
#include "counter/schema/initial.hpp"
#include "error/failure.hpp"
#include "group/fn/compile.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/trigger.hpp"
#include "item/schema/ui.hpp"
#include "recipe/fn/compile.hpp"
#include "recipe/fn/insert.hpp"
#include "recipe/schema/recipe.hpp"
#include "skb3-value/schema/value.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::item {

namespace {

[[noreturn]] void invalid_item(const char *message) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, message);
}

}

void compile(
    skb3::value::Value authored,
    Definition &definition,
    recipe::Catalog &recipes,
    outcome::Catalog &outcomes,
    serakki::config::Builder &builder
) {
    const auto ui = authored.at("ui").as_string();
    if (ui == "detail")
        definition.ui = Ui::detail;
    else if (ui == "action")
        definition.ui = Ui::action;
    else if (ui == "production")
        definition.ui = Ui::production;
    else
        invalid_item("Invalid item.ui.");

    const auto trigger = authored.at("trigger").as_string();
    if (trigger == "open")
        definition.trigger = Trigger::open;
    else if (trigger == "action")
        definition.trigger = Trigger::action;
    else
        invalid_item("Invalid item.trigger.");

    definition.artwork = serakki::artwork::compile(authored.at("artwork"), definition.idx, builder.config.conditions);

    if (const auto groups = authored.find("groups")) {
        definition.groups = group::compile(*groups, builder.config.groups);
    }

    if (const auto counters = authored.find("counters")) {
        definition.initial_counters = serakki::counter::compile(*counters, builder.config.counters);
    }

    if (const auto production = authored.find("production"); production && !production->is_null()) {
        if (const auto lines = production->find("lines")) {
            if (!lines->is_array()) invalid_item("production.lines must be array.");
            for (const auto line : *lines) {
                auto recipe = serakki::recipe::compile(line, definition.idx, outcomes, builder);
                const auto recipe_index = serakki::recipe::insert(recipes, std::move(recipe));
                definition.recipes.push_back(recipe_index);
            }
        }
    }

    if ((definition.ui == Ui::action || definition.trigger == Trigger::action) && definition.recipes.size() != 1)
        invalid_item("Item action UI or trigger requires exactly one Recipe.");

    if (const auto interactions = authored.find("interactions"); interactions && !interactions->is_null()) {
        if (!interactions->is_array()) invalid_item("item.interactions must be array.");
        definition.interactions.reserve(interactions->size());
        for (const auto interaction : *interactions) {
            definition.interactions.push_back(contact::compile(interaction, definition.idx, outcomes, builder));
        }
    }
}

}
