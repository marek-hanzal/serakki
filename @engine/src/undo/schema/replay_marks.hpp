#pragma once

#include <cstddef>

namespace serakki::undo {

    /*
     * Lengths of the side buffers that can grow when rewind temporarily removes
     * created entities. Replay discards only those temporary snapshots.
     */
    struct ReplayMarks {
        std::size_t items = 0;
        std::size_t spaces = 0;
        std::size_t jobs = 0;
    };

} // namespace serakki::undo
