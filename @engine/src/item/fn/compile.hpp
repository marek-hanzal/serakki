#pragma once

namespace serakki::config {
struct Builder;
}

namespace serakki::outcome {
struct Catalog;
}

namespace serakki::recipe {
struct Catalog;
}

namespace serakki::skb3::value {
struct Value;
}

namespace serakki::item {

struct Definition;

/*
 * Completes a registered Item after Conditions can be resolved. Registers its
 * Recipes in authored order so the later Interval pass can resolve Order targets.
 */
void compile(
    skb3::value::Value authored,
    Definition &definition,
    recipe::Catalog &recipes,
    outcome::Catalog &outcomes,
    serakki::config::Builder &builder
);

}
