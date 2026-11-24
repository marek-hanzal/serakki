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

#include <array>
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
        const auto [uid_value, duration, available, run_while, visible, ui_value, inputs, plan] = value::tuple<8>(line);
        Recipe recipe;
        recipe.uid = uid::read(uid_value);
        config::claim(builder, recipe.uid);
        recipe.owner_item = owner_item;
        recipe.runtime_ms = value::unsigned_integer(duration);

        const auto read_gate = [&](Value gate) {
            const Uid uid = uid::read_optional(gate);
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
        recipe.available_idx = read_gate(available);
        recipe.run_while_idx = read_gate(run_while);
        recipe.visible_idx = read_gate(visible);
        if (const auto ui = value::optional(ui_value)) {
            recipe.simple_ui = (value::text(*ui) == "simple");
        }

        if (!value::is_array(inputs)) {
            throw error::make(WireErrorCode::invalid_message, "line.input must be array.");
        }
        recipe.materials.reserve(value::size(inputs));
        for (const auto input : inputs) {
            const auto [type, amount, authored_query] = value::tuple<3>(input);
            if (value::text(type) != "materials") {
                throw error::make(WireErrorCode::invalid_message, "Unsupported production input type.");
            }
            const auto quantity = value::unsigned_integer(amount);
            if (quantity == 0) {
                throw error::make(WireErrorCode::invalid_message, "Material quantity must be positive.");
            }
            const auto query = serakki::query::read(authored_query, builder.config, false);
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
