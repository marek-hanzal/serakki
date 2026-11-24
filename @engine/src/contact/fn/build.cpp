#include "contact/fn/build.hpp"

#include "config/schema/config.hpp"
#include "contact/fn/lookup.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/index.hpp"
#include "contact/schema/match.hpp"
#include "contact/schema/rule.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/definition.hpp"
#include "selector/fn/matches.hpp"
#include "item/schema/catalog.hpp"

#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

namespace serakki::contact {

Match detail::scan(const serakki::config::Config &config, definition::Index source, definition::Index target) noexcept {
    const std::span definitions{config.items.entries};
    const auto &source_rules = config.items.entries[source].interactions;
    for (std::uint32_t rule_index = 0; rule_index < source_rules.size(); ++rule_index) {
        const auto &rule = source_rules[rule_index];
        if (rule.on == Direction::apply && serakki::selector::matches(definitions, target, rule.selector)) {
            return {Match::Kind::apply, rule_index};
        }
    }
    const auto &target_rules = config.items.entries[target].interactions;
    for (std::uint32_t rule_index = 0; rule_index < target_rules.size(); ++rule_index) {
        const auto &rule = target_rules[rule_index];
        if (rule.on == Direction::receive && serakki::selector::matches(definitions, source, rule.selector)) {
            return {Match::Kind::receive, rule_index};
        }
    }
    return {};
}

Index build(const serakki::config::Config &config) {
    constexpr std::size_t max_indexed_definitions = 512;
    const std::size_t definition_count = config.items.entries.size();
    Index index;
    if (definition_count == 0 || definition_count > max_indexed_definitions) return index;

    index.matches.resize(definition_count * definition_count);
    for (definition::Index source = 0; source < definition_count; ++source) {
        for (definition::Index target = 0; target < definition_count; ++target) {
            index.matches[static_cast<std::size_t>(source) * definition_count + target] =
                detail::scan(config, source, target);
        }
    }
    return index;
}

}
