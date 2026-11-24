#include "contact/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "config/schema/builder.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "outcome/fn/compile.hpp"
#include "outcome/schema/source.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"

#include <array>
#include <optional>
#include <string>
#include <string_view>

namespace serakki::contact {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using serakki::error::WireErrorCode;

    Rule compile(
        skb3::value::Value authored,
        definition::Index owner_item,
        outcome::Catalog &outcomes,
        Builder &builder
    ) {
        const auto [uid_value, on, selector_value, dragged_plan, receiver_plan] = value::tuple<5>(authored);
        Rule rule;
        rule.uid = uid::read(uid_value);
        config::claim(builder, rule.uid);
        const auto direction = value::text(on);
        if (direction == "apply") {
            rule.on = Direction::apply;
        } else if (direction == "receive") {
            rule.on = Direction::receive;
        } else {
            throw error::make(WireErrorCode::invalid_message, "Invalid interaction.on.");
        }

        rule.selector = selector::read(selector_value, builder.config);
        if (rule.selector.kind != selector::Kind::any && !definition::found(rule.selector.target)) {
            throw error::make(WireErrorCode::invalid_message, "Interaction selector definition is missing.");
        }

        if (const auto dragged = value::optional(dragged_plan); dragged && !value::is_null(*dragged)) {
            rule.dragged = outcome::compile(*dragged, outcome::Source::dragged, owner_item, outcomes, builder.config);
        }
        if (const auto receiver = value::optional(receiver_plan); receiver && !value::is_null(*receiver)) {
            rule.receiver =
                outcome::compile(*receiver, outcome::Source::receiver, owner_item, outcomes, builder.config);
        }
        return rule;
    }

} // namespace serakki::contact
