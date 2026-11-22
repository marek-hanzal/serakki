#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::studio::instances {

/*
 * Limits the Studio instance query by runtime Item identity, definition or
 * space. An empty identity list uses Runtime iteration order. Explicit
 * identities also report missing Items and collapse duplicates.
 */
struct Filter {
    std::optional<serakki::identity::Identity> space;
    std::optional<serakki::uid::Uid> definition;
    std::vector<serakki::uid::Uid> definitions;
    std::vector<serakki::identity::Identity> items;
};

}
