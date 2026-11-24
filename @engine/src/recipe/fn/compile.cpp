#include "recipe/fn/compile.hpp"

#include "condition/fn/find.hpp"
#include "config/fn/claim.hpp"
#include "config/schema/builder.hpp"
#include "config/schema/config.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "query/fn/read.hpp"
#include "query/schema/query.hpp"
#include "recipe/schema/input.hpp"
#include "recipe/schema/recipe.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::recipe {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using serakki::definition::kNoIndex;
    using serakki::error::WireErrorCode;
    using serakki::skb3::value::Value;
    using serakki::uid::Uid;

    Recipe compile(Value line, definition::Index owner_item, Builder &builder) {
        Recipe recipe;
        recipe.uid = uid::read(value::at(line, "uid"));
        config::claim(builder, recipe.uid);
        recipe.owner_item = owner_item;
        recipe.runtime_ms = value::unsigned_integer(value::at(line, "runtimeMs"));

        const auto read_gate = [&](std::string_view field) {
            const Uid uid = uid::read(line, field);
            if (uid == 0) {
                return kNoIndex;
            }
            const definition::Index index = condition::find(builder.config.conditions, owner_item, uid);
            if (index == kNoIndex) {
                throw error::make(
                    WireErrorCode::invalid_message,
                    "Recipe gate must reference a Condition of its Item."
                );
            }
            return index;
        };
        recipe.available_idx = read_gate("available");
        recipe.run_while_idx = read_gate("runWhile");
        recipe.visible_idx = read_gate("visible");
        if (const auto ui = value::find(line, "ui")) {
            recipe.simple_ui = (value::text(*ui) == "simple");
        }

        const auto inputs = value::at(line, "input");
        if (!value::is_array(inputs)) {
            throw error::make(WireErrorCode::invalid_message, "line.input must be array.");
        }
        recipe.materials.reserve(value::size(inputs));
        for (const auto input : inputs) {
            if (value::text(value::at(input, "type")) != "materials") {
                throw error::make(WireErrorCode::invalid_message, "Unsupported production input type.");
            }
            const auto quantity = value::unsigned_integer(value::at(input, "quantity"));
            if (quantity == 0) {
                throw error::make(WireErrorCode::invalid_message, "Material quantity must be positive.");
            }
            const auto query = serakki::query::read(value::at(input, "query"), builder.config, false);
            if (query.selector.kind != serakki::selector::Kind::any && !definition::found(query.selector.target)) {
                throw error::make(WireErrorCode::invalid_message, "Material selector definition is missing.");
            }
            recipe.materials.push_back(
                {
                    .quantity = quantity,
                    .selector_idx = query.selector.target.index,
                    .selector_kind = query.selector.kind,
                    .reach = query.reach,
                }
            );
        }

        return recipe;
    }

} // namespace serakki::recipe
