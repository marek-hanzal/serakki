#include "contact/fn/build.hpp"

#include "config/schema/config.hpp"
#include "contact/fn/lookup.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/index.hpp"
#include "contact/schema/match.hpp"
#include "contact/schema/row.hpp"
#include "contact/schema/rule.hpp"
#include "contact/schema/target.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "group/schema/catalog.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <utility>
#include <vector>

namespace serakki::contact {

    namespace {

        /* Records only rules that may precede the owner's first Any in this direction. */
        void insert(Row &row, const selector::Selector &selector, std::uint32_t rule_index, std::size_t group_count) {
            if (row.any_rule != Row::kNoRule) {
                return;
            }
            const auto target = selector.target.index;
            switch (selector.kind) {
            case selector::Kind::any:
                row.any_rule = rule_index;
                break;
            case selector::Kind::item:
                row.item_rules.push_back({target, rule_index});
                break;
            case selector::Kind::group:
                if (row.group_rules.empty()) {
                    row.group_rules.resize(group_count, Row::kNoRule);
                }
                if (row.group_rules[target] == Row::kNoRule) {
                    row.group_rules[target] = rule_index;
                    row.groups |= group::Membership::Mask{1} << target;
                }
                break;
            }
        }

        /* Only the earliest rule for each exact Item can win the authored order. */
        void order(Row &row) {
            std::ranges::sort(row.item_rules, {}, [](const Target &entry) {
                return std::pair{entry.item, entry.rule_index};
            });
            const auto duplicates = std::ranges::unique(row.item_rules, {}, &Target::item);
            row.item_rules.erase(duplicates.begin(), duplicates.end());
        }

    } // namespace

    Index build(const serakki::config::Config &config) {
        constexpr std::size_t max_dense_definitions = 512;
        const std::size_t definition_count = config.items.entries.size();
        Index sparse;
        sparse.apply.resize(definition_count);
        sparse.receive.resize(definition_count);
        for (definition::Index owner = 0; owner < definition_count; ++owner) {
            const auto &rules = config.items.entries[owner].interactions;
            auto &apply = sparse.apply[owner];
            auto &receive = sparse.receive[owner];
            for (std::uint32_t rule_index = 0; rule_index < rules.size(); ++rule_index) {
                const auto &rule = rules[rule_index];
                insert(
                    rule.on == Direction::apply ? apply : receive,
                    rule.selector,
                    rule_index,
                    config.groups.uids.size()
                );
            }
            order(apply);
            order(receive);
        }
        if (definition_count > max_dense_definitions) {
            return sparse;
        }

        Index dense;
        dense.matches.resize(definition_count * definition_count);
        for (definition::Index source = 0; source < definition_count; ++source) {
            for (definition::Index target = 0; target < definition_count; ++target) {
                dense.matches[static_cast<std::size_t>(source) * definition_count + target] =
                    detail::lookup(sparse, config.items, source, target);
            }
        }
        return dense;
    }

} // namespace serakki::contact
