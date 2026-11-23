#pragma once

namespace neon {
class Config;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::item::group {

struct Membership;

/*
 * Resolves one Item's Group UIDs against the admitted project catalog.
 * Each UID must resolve and occur once within this Item's membership.
 */
[[nodiscard]] Membership compile(skb3::value::Value authored, const neon::Config &config);

}
