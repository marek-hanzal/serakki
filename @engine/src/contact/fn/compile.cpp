#include "contact/fn/compile.hpp"

#include "config/config_builder.hpp"
#include "outcome/fn/compile.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "definition/schema/def_ref.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/schema/value.hpp"

#include <optional>
#include <string>
#include <string_view>

namespace serakki::contact {

using neon::ConfigBuilder;
using neon::Failure;
using neon::WireErrorCode;

Rule compile(
    skb3::value::Value authored, neon::DefIdx owner_item, outcome::Catalog &outcomes, ConfigBuilder &builder
) {
    Rule rule;
    rule.uid = ConfigBuilder::read_uid(authored.at("uid"));
    builder.own_uid(rule.uid);
    const auto direction = authored.at("on").as_string();
    if (direction == "apply")
        rule.on = Direction::apply;
    else if (direction == "receive")
        rule.on = Direction::receive;
    else
        throw Failure(WireErrorCode::invalid_message, "Invalid interaction.on.");

    rule.selector = selector::read(authored.at("selector"), builder);
    if (rule.selector.kind != selector::Kind::any && !rule.selector.target.found())
        throw Failure(WireErrorCode::invalid_message, "Interaction selector definition is missing.");

    if (const auto dragged = authored.find("dragged"); dragged && !dragged->is_null())
        rule.dragged = outcome::compile(*dragged, outcome::Source::interaction, owner_item, outcomes, builder);
    if (const auto receiver = authored.find("receiver"); receiver && !receiver->is_null())
        rule.receiver = outcome::compile(*receiver, outcome::Source::interaction, owner_item, outcomes, builder);
    return rule;
}

}
