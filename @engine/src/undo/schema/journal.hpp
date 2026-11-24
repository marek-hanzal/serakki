#pragma once

#include "session/schema/header.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "undo/schema/counter_snapshot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/item_snapshot.hpp"
#include "undo/schema/job_snapshot.hpp"
#include "undo/schema/mark.hpp"
#include "undo/schema/move_snapshot.hpp"
#include "undo/schema/space_snapshot.hpp"

#include <cstdint>
#include <vector>

namespace serakki::undo {

    /*
     * Command-local undo storage. Entries carry small values inline. The
     * side buffers hold larger values by index so the main journal stays dense.
     */
    struct Journal {
        /* The outermost transaction controls journal and deferred slot release. */
        std::uint32_t transaction_depth = 0;

        /* Nested reads use a cursor into the draft. Applying entries suspends logging. */
        std::uint32_t rewind_depth = 0;
        Mark cursor = 0;
        bool applying = false;

        std::vector<Entry> entries;
        std::vector<serakki::session::Header> headers;
        std::vector<serakki::space::runtime::AtmosphereOverride> atmospheres;
        std::vector<ItemSnapshot> items;
        std::vector<SpaceSnapshot> spaces;
        std::vector<JobSnapshot> jobs;
        std::vector<MoveSnapshot> moves;
        std::vector<CounterSnapshot> counter_adds;
    };

} // namespace serakki::undo
