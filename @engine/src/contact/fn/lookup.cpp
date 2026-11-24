#include "contact/fn/lookup.hpp"

#include "contact/schema/index.hpp"
#include "contact/schema/match.hpp"
#include "contact/schema/row.hpp"
#include "contact/schema/target.hpp"
#include "definition/schema/index.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"

#include <algorithm>
#include <bit>
#include <cstdint>
#include <functional>
#include <vector>

namespace serakki::contact {

    namespace {

        /* Finds the earliest eligible rule among the three compiled selector kinds. */
        std::uint32_t first(const Row &row, const item::Catalog &items, definition::Index opponent) noexcept {
            auto rule_index = row.any_rule;
            const auto exact = std::ranges::lower_bound(row.item_rules, opponent, {}, &Target::item);
            if (exact != row.item_rules.end() && exact->item == opponent) {
                rule_index = exact->rule_index;
            }
            if (row.groups == 0) {
                return rule_index;
            }

            auto groups = row.groups & items.entries[opponent].groups.mask;
            while (groups != 0) {
                rule_index = std::min(rule_index, row.group_rules[std::countr_zero(groups)]);
                groups &= groups - 1;
            }
            return rule_index;
        }

    } // namespace

    Match detail::lookup(
        const Index &index,
        const item::Catalog &items,
        definition::Index source,
        definition::Index target
    ) noexcept {
        const auto apply_rule = first(index.apply[source], items, target);
        if (apply_rule != Row::kNoRule) {
            return {Match::Kind::apply, apply_rule};
        }

        const auto receive_rule = first(index.receive[target], items, source);
        if (receive_rule != Row::kNoRule) {
            return {Match::Kind::receive, receive_rule};
        }
        return {};
    }

} // namespace serakki::contact
