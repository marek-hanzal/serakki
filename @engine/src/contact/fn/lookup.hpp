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

        /* Resolves compiled selector rows and supplies the entries of the small pair table. */
        [[nodiscard]] Match lookup(
            const Index &index,
            const item::Catalog &items,
            definition::Index source,
            definition::Index target
        ) noexcept;

    } // namespace detail

    /*
     * Resolves the header for two admitted definition indices. Routing needs the
     * match kind to admit an occupied cell, and contact selection uses its rule.
     */
    [[nodiscard]] inline Match lookup(
        const serakki::config::Config &config,
        definition::Index source,
        definition::Index target
    ) noexcept {
        const auto &matches = config.contacts.matches;
        if (!matches.empty()) {
            return matches[static_cast<std::size_t>(source) * config.items.entries.size() + target];
        }
        return detail::lookup(config.contacts, config.items, source, target);
    }

} // namespace serakki::contact
