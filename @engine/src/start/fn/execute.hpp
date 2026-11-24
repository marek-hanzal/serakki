#pragma once

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::start {

    /*
     * Initializes the configured Global Spaces and their Boards in authored
     * order, then selects Home. The Session must be empty. The caller owns
     * the savepoint and settles the resulting records.
     */
    void execute(serakki::session::Session &session, serakki::record::Records &records);

} // namespace serakki::start
