#pragma once

#include "definition/schema/def_ref.hpp"
#include "item-group/fn/contains.hpp"
#include "item-group/schema/membership.hpp"
#include "item/schema/definition.hpp"
#include "kernel/types.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <span>

namespace serakki::selector {

/*
 * Tests an admitted selector against an Item definition. Any accepts every
 * Item. Item compares indices. Group reads the membership mask compiled
 * against the same Group catalog as the target index.
 */
[[nodiscard]] inline bool matches(
    std::span<const serakki::item::Definition> definitions,
    neon::DefIdx item_index,
    Kind kind,
    neon::DefIdx target_index
) noexcept {
    switch (kind) {
    case Kind::any:
        return true;
    case Kind::item:
        return target_index == item_index;
    case Kind::group:
        return serakki::item::group::contains(definitions[item_index].groups, target_index);
    }
    return false;
}

/*
 * Tests a Selector read from authored rules. An unresolved named target
 * matches nothing. Any needs no target reference.
 */
[[nodiscard]] inline bool matches(
    std::span<const serakki::item::Definition> definitions, neon::DefIdx item_index, const Selector &selector
) noexcept {
    if (selector.kind == Kind::any) return true;
    return selector.target.found() && matches(definitions, item_index, selector.kind, selector.target.idx);
}

}
