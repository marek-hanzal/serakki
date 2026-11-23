#pragma once

#include "kernel/types.hpp"

namespace serakki::config {
struct Builder;
}

namespace serakki::outcome {
struct Catalog;
}

namespace serakki::skb3::value {
struct Value;
}

namespace serakki::contact {

struct Rule;

/*
 * Compiles one authored Apply/Receive rule. Claims its UID and admits the
 * direction and selector before compiling the two optional Outcome branches.
 */
[[nodiscard]] Rule compile(
    skb3::value::Value authored,
    neon::DefIdx owner_item,
    outcome::Catalog &outcomes,
    serakki::config::Builder &builder
);

}
