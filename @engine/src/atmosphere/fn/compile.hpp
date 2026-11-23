#pragma once

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::atmosphere {

struct Catalog;

/*
 * Compiles the project's Atmospheres before Space defaults and Conditions
 * bind references. Claims definition and phase UIDs in authored order.
 * Phases with the same start keep their authored order within a definition.
 */
[[nodiscard]] Catalog compile(skb3::value::Value authored, neon::ConfigBuilder &builder);

}
