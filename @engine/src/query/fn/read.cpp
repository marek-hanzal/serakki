#include "query/fn/read.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"

#include <array>
#include <string>
#include <string_view>

namespace serakki::query {

    namespace value = skb3::value;

    Query read(skb3::value::Value authored, const config::Config &config, bool allow_world) {
        const auto [selector, distance] = value::tuple<2>(authored);
        return {selector::read(selector, config), read_reach(distance, allow_world)};
    }

    Reach read_reach(skb3::value::Value authored, bool allow_world) {
        const auto distance = value::text(authored);
        if (distance == "any") {
            return Reach::board;
        }
        if (distance == "self") {
            return Reach::self;
        }
        if (distance == "close") {
            return Reach::adjacent;
        }
        if (distance == "near-close") {
            return Reach::adjacent_or_two;
        }
        if (distance == "near") {
            return Reach::two;
        }
        if (distance == "far") {
            return Reach::away;
        }
        if (allow_world && distance == "spaces") {
            return Reach::world;
        }
        throw error::make(serakki::error::WireErrorCode::invalid_message, "Invalid query distance.");
    }

} // namespace serakki::query
