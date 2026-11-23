#pragma once

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::item {

struct Definition;

/*
 * Completes a registered Item after Conditions can be resolved. Registers its
 * Recipes in authored order so the later Interval pass can resolve Order targets.
 */
void compile(skb3::value::Value authored, Definition &definition, neon::ConfigBuilder &builder);

}
