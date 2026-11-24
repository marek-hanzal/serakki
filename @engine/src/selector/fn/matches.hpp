#pragma once

#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "group/fn/contains.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/definition.hpp"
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
        definition::Index item_index,
        Kind kind,
        definition::Index target_index
    ) noexcept {
        switch (kind) {
        case Kind::any:
            return true;
        case Kind::item:
            return target_index == item_index;
        case Kind::group:
            return serakki::group::contains(definitions[item_index].groups, target_index);
        }
        return false;
    }

    /*
     * Tests a Selector read from authored rules. An unresolved named target
     * matches nothing. Any needs no target reference.
     */
    [[nodiscard]] inline bool matches(
        std::span<const serakki::item::Definition> definitions,
        definition::Index item_index,
        const Selector &selector
    ) noexcept {
        if (selector.kind == Kind::any) {
            return true;
        }
        return definition::found(selector.target) &&
               matches(definitions, item_index, selector.kind, selector.target.index);
    }

} // namespace serakki::selector
