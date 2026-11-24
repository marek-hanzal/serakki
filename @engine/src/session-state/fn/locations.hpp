#pragma once

#include "session-state/schema/issue.hpp"
#include "session-state/schema/role.hpp"

#include <vector>

namespace serakki::space {
    struct Catalog;
}

namespace serakki::session::state {

    struct State;

    /*
     * Checks the Item placements in a snapshot against the active Space layouts.
     * The role index resolves each location's Space. Invalid cells are appended
     * in Item order, followed by occupied cells in order of their first Item.
     * An Item referencing an uninitialized Space fails the snapshot immediately.
     */
    void locations(const State &state, const space::Catalog &spaces, const Roles &roles, std::vector<Issue> &issues);

} // namespace serakki::session::state
