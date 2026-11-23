#pragma once

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::selector {

struct Selector;

/*
 * Reads the authored selector and binds a named Item or Group to Config's
 * definition index. The caller owns the failure policy for a missing UID.
 */
[[nodiscard]] Selector read(skb3::value::Value authored, const neon::ConfigBuilder &builder);

}
