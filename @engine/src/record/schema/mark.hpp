#pragma once

#include <cstddef>

namespace serakki::record {

    /*
     * A position inside one command. An Outcome keeps it with its Session
     * savepoint so rolling back mutations also drops their unpublished facts.
     */
    struct Mark {
        /* First record index to discard on rollback. */
        std::size_t entry_count = 0;

        /* First Item capture index to discard on rollback. */
        std::size_t capture_count = 0;

        /* Whether the retained records contain a Job start. */
        bool has_job_starts = false;
    };

} // namespace serakki::record
