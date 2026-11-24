#pragma once

#include "config/schema/config.hpp"
#include "contact/schema/index.hpp"
#include "contact/schema/match.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"

#include <cstddef>
#include <vector>

namespace serakki::contact {

namespace detail {

/* Scans the authored lists in precedence order for both build and direct lookup. */
[[nodiscard]] Match scan(const serakki::config::Config &config, definition::Index source, definition::Index target) noexcept;

}

/*
 * Resolves the header for two admitted definition indices. Routing needs the
 * match kind to admit an occupied cell, and contact selection uses its rule.
 */
[[nodiscard]] inline Match lookup(
    const serakki::config::Config &config, definition::Index source, definition::Index target
) noexcept {
    const auto &matches = config.contacts.matches;
    if (!matches.empty()) {
        return matches[static_cast<std::size_t>(source) * config.items.entries.size() + target];
    }
    return detail::scan(config, source, target);
}

}
