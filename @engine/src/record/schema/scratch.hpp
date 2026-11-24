#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

namespace serakki::record {

    /*
     * Reused buffers for matching Job starts with terminal records from the
     * same command. The bits are meaningful only for a selection with starts.
     */
    struct Scratch {
        /* Terminal Jobs indexed by identity offset from the command's first issued identity. */
        std::vector<std::uint64_t> terminal_job_bits;

        /* Words set by the last matching pass, so reuse clears just those words. */
        std::vector<std::size_t> touched_words;
    };

} // namespace serakki::record
