#pragma once

#include <string_view>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::skb3::query {

struct Context;

/*
 * Admits one complete query and writes its SKB3 reply from the settled
 * Session. Each operation reads the projection or checkpoint it owns.
 */
void handle(std::string_view bytes, Writer &output, const Context &context);

}
