#pragma once

#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::board::view {

    /*
     * Links a Board rebuild or destruction to the publication sequence.
     * A destroyed Space can direct the host back to its home Space.
     */
    struct Notice {
        std::uint64_t sequence = 0;
        serakki::uid::Uid dest_space_uid = 0;
        serakki::uid::Uid destroyed_space_uid = 0; // 0 means "rebuilt", nonzero means "destroyed"
        bool home = false;
    };

} // namespace serakki::board::view
