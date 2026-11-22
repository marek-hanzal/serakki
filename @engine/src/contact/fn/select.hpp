#pragma once

#include "kernel/types.hpp"

namespace neon {
class Config;
struct InteractionDef;
}

namespace serakki::contact {

/*
 * Resolves the winning Apply/Receive rule for a pair of Item definitions.
 * Config owns precedence. The returned rule belongs to the matched Item
 * definition and lives as long as Config. A null result means no match.
 */
[[nodiscard]] const neon::InteractionDef *select(
    const neon::Config &config,
    neon::DefIdx source_def,
    neon::DefIdx target_def
) noexcept;

}
