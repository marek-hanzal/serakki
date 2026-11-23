#pragma once

namespace neon {
class Config;
}

namespace serakki::contact {

struct Index;

/*
 * Resolves the contact index after all Item rules and selectors are admitted.
 * Every entry uses the same precedence as direct lookup.
 */
[[nodiscard]] Index build(const neon::Config &config);

}
