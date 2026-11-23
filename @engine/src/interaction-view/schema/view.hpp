#pragma once

#include "identity/schema/identity.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "item-reference/schema/board.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction::view {

/*
 * One host gesture tracked by Presentation. The hold reserves its source
 * and target revision orders updates from the host.
 */
struct View {
    std::uint64_t id = 0;
    serakki::identity::Identity hold = 0;
    serakki::item::reference::Board source{};
    std::uint64_t target_rev = 0;
    std::optional<Target> target;
    Invalidation invalidated = Invalidation::none;
};

}
