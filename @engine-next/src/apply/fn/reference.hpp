#pragma once

#include "apply/schema/applied.hpp"

#include <optional>

namespace serakki::inline next {
    // An Item as a request names it: exactly by revision, or as a player saw it.
    struct ItemReference {
        Identity item = 0;
        std::optional<Identity> revision;
        Uid uid = 0;
        Location location;
    };

    // The Item a tool names exactly: present, at the revision it named.
    [[nodiscard]] std::expected<std::uint32_t, Failure> resolve_exact(const WorldRead &read, Identity item,
                                                                       Identity revision);
    // The Item a player saw on a Board: present with that definition at that cell.
    [[nodiscard]] std::expected<std::uint32_t, Failure> resolve_seen(const WorldRead &read, Identity item, Uid uid,
                                                                      const Location &location);
    [[nodiscard]] std::expected<std::uint32_t, Failure> resolve(const WorldRead &read, const ItemReference &reference);
    // Whether a live Item still matches what a player saw.
    [[nodiscard]] bool seen_as(const WorldRead &read, std::uint32_t row, Uid uid, const Location &location);
} // namespace serakki::inline next
