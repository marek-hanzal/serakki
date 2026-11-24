#pragma once

namespace serakki::session {
    struct Session;
}

namespace serakki::session::index {

    /*
     * Compares Board occupancy, Item and Space counts, and ordered Inventory
     * lists against the live rows. Explicit inspection and rollback tests use
     * this check because a checkpoint captures rows and rebuilds these indexes.
     */
    void validate(const serakki::session::Session &session);

} // namespace serakki::session::index
