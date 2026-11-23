#pragma once

#include "config/config.hpp"
#include "contact/schema/index.hpp"
#include "contact/schema/match.hpp"
#include "kernel/types.hpp"

#include <cstddef>
#include <span>
#include <vector>

namespace serakki::contact {

namespace detail {

/* Scans the authored lists in precedence order for both build and direct lookup. */
[[nodiscard]] Match scan(const neon::Config &config, neon::DefIdx source, neon::DefIdx target) noexcept;

}

/*
 * Resolves the header for two admitted definition indices. Routing needs the
 * match kind to admit an occupied cell, and contact selection uses its rule.
 */
[[nodiscard]] inline Match lookup(const neon::Config &config, neon::DefIdx source, neon::DefIdx target) noexcept {
    const auto &matches = config.contacts().matches;
    if (!matches.empty()) {
        return matches[static_cast<std::size_t>(source) * config.items().size() + target];
    }
    return detail::scan(config, source, target);
}

}
