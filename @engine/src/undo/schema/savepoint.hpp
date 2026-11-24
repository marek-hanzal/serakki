#pragma once

#include "undo/schema/marks.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::undo {

    /*
     * Owns one nested undo boundary for the lifetime of a C++ scope. Destruction
     * rolls back an open boundary. Accepting the boundary keeps its writes in the
     * enclosing transaction.
     */
    struct Savepoint {
        explicit Savepoint(serakki::session::Session &owner) noexcept;
        ~Savepoint();
        Savepoint(const Savepoint &) = delete;
        Savepoint &operator=(const Savepoint &) = delete;

        /* Borrows the live Session while this boundary is open. Commit clears it. */
        serakki::session::Session *session;

        /* Entry and snapshot lengths to restore when the boundary rolls back. */
        Marks marks;

        /* Draft dirtiness at entry, including writes from an enclosing boundary. */
        bool dirty_at_entry;
    };

} // namespace serakki::undo
