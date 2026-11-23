#include "recipe/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "uid/fn/read.hpp"
#include "condition/fn/find.hpp"
#include "config/schema/config.hpp"
#include "config/schema/builder.hpp"
#include "outcome/fn/compile.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "query/fn/read.hpp"
#include "recipe/schema/recipe.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"
#include "recipe/schema/input.hpp"
#include "definition/schema/def_ref.hpp"
#include "query/schema/query.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <optional>
#include <string_view>
#include <vector>
#include <string>

namespace serakki::recipe {

using serakki::config::Builder;
using neon::DefIdx;
using neon::Failure;
using neon::kNoDef;
using neon::WireErrorCode;
using serakki::skb3::value::Value;
using serakki::uid::Uid;

Recipe compile(
    Value line, DefIdx owner_item, outcome::Catalog &outcomes, Builder &builder
) {
    Recipe recipe;
    recipe.uid = uid::read(line.at("uid"));
    config::claim(builder, recipe.uid);
    recipe.owner_item = owner_item;
    recipe.runtime_ms = skb3::value::unsigned_integer(line.at("runtimeMs"));

    const auto read_gate = [&](std::string_view field) {
        const Uid uid = uid::read(line, field);
        if (uid == 0) return kNoDef;
        const DefIdx index = condition::find(builder.config.conditions, owner_item, uid);
        if (index == kNoDef)
            throw Failure(WireErrorCode::invalid_message, "Recipe gate must reference a Condition of its Item.");
        return index;
    };
    recipe.available_idx = read_gate("available");
    recipe.run_while_idx = read_gate("runWhile");
    recipe.visible_idx = read_gate("visible");
    if (const auto ui = line.find("ui")) {
        recipe.simple_ui = (ui->as_string() == "simple");
    }

    const auto inputs = line.at("input");
    if (!inputs.is_array()) throw Failure(WireErrorCode::invalid_message, "line.input must be array.");
    recipe.materials.reserve(inputs.size());
    for (const auto input : inputs) {
        if (input.at("type").as_string() != "materials")
            throw Failure(WireErrorCode::invalid_message, "Unsupported production input type.");
        const auto quantity = skb3::value::unsigned_integer(input.at("quantity"));
        if (quantity == 0) throw Failure(WireErrorCode::invalid_message, "Material quantity must be positive.");
        const auto query = serakki::query::read(input.at("query"), builder.config, false);
        if (query.selector.kind != serakki::selector::Kind::any && !query.selector.target.found())
            throw Failure(WireErrorCode::invalid_message, "Material selector definition is missing.");
        recipe.materials.push_back({
            .quantity = quantity,
            .selector_idx = query.selector.target.idx,
            .selector_kind = query.selector.kind,
            .reach = query.reach,
        });
    }

    recipe.outcome = outcome::compile(
        line.at("outcome"), outcome::Source::production, owner_item, outcomes, builder.config
    );
    return recipe;
}

}
