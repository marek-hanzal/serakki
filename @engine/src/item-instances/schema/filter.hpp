#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::item::instances {

    /*
     * Selects live Item instances. Explicit identities report missing Items
     * and collapse duplicates. Matches use Session order.
     */
    struct Filter {
        /* The exact Space whose live Items can match, when supplied. */
        std::optional<serakki::identity::Identity> space;

        /* The single definition and the definition set intersect when both are supplied. */
        std::optional<serakki::uid::Uid> definition;
        std::vector<serakki::uid::Uid> definitions;

        /* Session Item identities requested by the caller, or an empty list for traversal. */
        std::vector<serakki::identity::Identity> items;
    };

} // namespace serakki::item::instances
