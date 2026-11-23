#include "contact/fn/select.hpp"

#include "config/config.hpp"
#include "contact/fn/lookup.hpp"
#include "contact/schema/match.hpp"
#include "contact/schema/rule.hpp"
#include "kernel/types.hpp"
#include "item/schema/definition.hpp"

#include <vector>

namespace serakki::contact {

const Rule *select(
    const neon::Config &config,
    neon::DefIdx source_def,
    neon::DefIdx target_def
) noexcept {
    const Match match = lookup(config, source_def, target_def);
    if (match.kind == Match::Kind::none) return nullptr;
    const neon::DefIdx owner_def = match.kind == Match::Kind::apply ? source_def : target_def;
    return &config.item(owner_def).interactions[match.rule_index];
}

}
