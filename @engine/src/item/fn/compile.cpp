#include "item/fn/compile.hpp"

#include "artwork/fn/compile.hpp"
#include "artwork/schema/definition.hpp"
#include "config/schema/config.hpp"
#include "config/schema/builder.hpp"
#include "contact/fn/compile.hpp"
#include "contact/schema/rule.hpp"
#include "counter/fn/compile.hpp"
#include "counter/schema/initial.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "group/fn/compile.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/trigger.hpp"
#include "item/schema/ui.hpp"
#include "recipe/fn/compile.hpp"
#include "recipe/fn/insert.hpp"
#include "recipe/schema/recipe.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::item {

namespace value = skb3::value;

namespace {

[[noreturn]] void invalid_item(const char *message) {
    throw error::make(serakki::error::WireErrorCode::invalid_message, message);
}

}

void compile(
    skb3::value::Value authored,
    Definition &definition,
    recipe::Catalog &recipes,
    outcome::Catalog &outcomes,
    serakki::config::Builder &builder
) {
    const auto ui = value::text(value::at(authored, "ui"));
    if (ui == "detail")
        definition.ui = Ui::detail;
    else if (ui == "action")
        definition.ui = Ui::action;
    else if (ui == "production")
        definition.ui = Ui::production;
    else
        invalid_item("Invalid item.ui.");

    const auto trigger = value::text(value::at(authored, "trigger"));
    if (trigger == "open")
        definition.trigger = Trigger::open;
    else if (trigger == "action")
        definition.trigger = Trigger::action;
    else
        invalid_item("Invalid item.trigger.");

    definition.artwork = serakki::artwork::compile(
        value::at(authored, "artwork"), definition.index, builder.config.conditions
    );

    if (const auto groups = value::find(authored, "groups")) {
        definition.groups = group::compile(*groups, builder.config.groups);
    }

    if (const auto counters = value::find(authored, "counters")) {
        definition.initial_counters = serakki::counter::compile(*counters, builder.config.counters);
    }

    if (const auto production = value::find(authored, "production"); production && !value::is_null(*production)) {
        if (const auto lines = value::find(*production, "lines")) {
            if (!value::is_array(*lines)) invalid_item("production.lines must be array.");
            for (const auto line : *lines) {
                auto recipe = serakki::recipe::compile(line, definition.index, outcomes, builder);
                const auto recipe_index = serakki::recipe::insert(recipes, std::move(recipe));
                definition.recipes.push_back(recipe_index);
            }
        }
    }

    if ((definition.ui == Ui::action || definition.trigger == Trigger::action) && definition.recipes.size() != 1)
        invalid_item("Item action UI or trigger requires exactly one Recipe.");

    if (const auto interactions = value::find(authored, "interactions");
        interactions && !value::is_null(*interactions)) {
        if (!value::is_array(*interactions)) invalid_item("item.interactions must be array.");
        definition.interactions.reserve(value::size(*interactions));
        for (const auto interaction : *interactions) {
            definition.interactions.push_back(contact::compile(interaction, definition.index, outcomes, builder));
        }
    }
}

}
