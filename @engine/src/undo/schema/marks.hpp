#pragma once

#include "undo/schema/mark.hpp"

#include <cstddef>

namespace serakki::undo {

    /*
     * Journal and side-buffer lengths saved on transaction entry.
     * Rollback truncates each buffer here after undoing the new entries.
     */
    struct Marks {
        Mark log = 0;
        std::size_t headers = 0;
        std::size_t atmospheres = 0;
        std::size_t items = 0;
        std::size_t spaces = 0;
        std::size_t jobs = 0;
        std::size_t moves = 0;
        std::size_t counter_adds = 0;
    };

} // namespace serakki::undo
