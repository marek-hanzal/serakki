#include "contact/fn/select.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "contact/schema/rule.hpp"
#include "kernel/types.hpp"

#include <vector>

namespace serakki::contact {

const Rule *select(
    const neon::Config &config,
    neon::DefIdx source_def,
    neon::DefIdx target_def
) noexcept {
    const neon::InteractionHit hit = config.lookup_interaction(source_def, target_def);
    if (hit.kind == neon::InteractionHit::kNone) return nullptr;
    const neon::DefIdx owner_def = hit.kind == neon::InteractionHit::kApply ? source_def : target_def;
    return &config.item(owner_def).interactions[hit.rule_index];
}

}
