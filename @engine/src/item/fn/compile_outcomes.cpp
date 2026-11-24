#include "item/fn/compile_outcomes.hpp"

#include "config/schema/builder.hpp"
#include "contact/fn/compile.hpp"
#include "contact/schema/rule.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item/schema/definition.hpp"
#include "outcome/fn/compile.hpp"
#include "outcome/schema/source.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::item {

    namespace value = skb3::value;

    void compile_outcomes(
        value::Value authored,
        Definition &definition,
        recipe::Catalog &recipes,
        outcome::Catalog &outcomes,
        config::Builder &builder
    ) {
        if (!definition.recipes.empty()) {
            const auto lines = value::at(value::at(authored, "production"), "lines");
            for (std::uint32_t line_index = 0; line_index < definition.recipes.size(); ++line_index) {
                const auto line = value::element(lines, line_index);
                auto &recipe = recipes.entries[definition.recipes[line_index]];
                recipe.outcome = outcome::compile(
                    value::at(line, "outcome"),
                    outcome::Source::production,
                    definition.index,
                    outcomes,
                    builder.config
                );
            }
        }
        if (const auto interactions = value::find(authored, "interactions");
            interactions && !value::is_null(*interactions)) {
            if (!value::is_array(*interactions)) {
                throw error::make(error::WireErrorCode::invalid_message, "Item interactions must be an array.");
            }
            definition.interactions.reserve(value::size(*interactions));
            for (const auto interaction : *interactions) {
                definition.interactions.push_back(contact::compile(interaction, definition.index, outcomes, builder));
            }
        }
    }

} // namespace serakki::item
