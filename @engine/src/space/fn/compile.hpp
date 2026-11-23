#pragma once

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::space {

struct Definition;

/*
 * Fills a freshly registered Space definition with its admitted layout,
 * default Atmosphere and starting Items. Starting Items keep their authored
 * order so initialization and reset issue their identities in that order.
 */
void compile(skb3::value::Value authored, Definition &definition, const neon::ConfigBuilder &builder);

}
