#pragma once

#include "kernel/types.hpp"

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::atmosphere {

struct Definition;

/*
 * Compiles one Atmosphere before Space defaults and Conditions reference
 * it. It claims the definition and phase UIDs and admits each start time.
 * Phases with the same start keep their authored order.
 */
[[nodiscard]] Definition compile(skb3::value::Value authored, neon::DefIdx index, neon::ConfigBuilder &builder);

}
