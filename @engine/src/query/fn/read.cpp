#include "query/fn/read.hpp"

#include "error/failure.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/schema/value.hpp"

#include <string>
#include <string_view>

namespace serakki::query {

Query read(skb3::value::Value authored, const neon::ConfigBuilder &builder, bool allow_world) {
    return {selector::read(authored.at("selector"), builder), read_reach(authored.at("distance"), allow_world)};
}

Reach read_reach(skb3::value::Value authored, bool allow_world) {
    const auto distance = authored.as_string();
    if (distance == "any") return Reach::board;
    if (distance == "self") return Reach::self;
    if (distance == "close") return Reach::adjacent;
    if (distance == "near-close") return Reach::adjacent_or_two;
    if (distance == "near") return Reach::two;
    if (distance == "far") return Reach::away;
    if (allow_world && distance == "spaces") return Reach::world;
    throw neon::Failure(neon::WireErrorCode::invalid_message, "Invalid query distance.");
}

}
