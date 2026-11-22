#pragma once

#include "runtime-undo/schema/counter_snapshot.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/item_snapshot.hpp"
#include "runtime-undo/schema/job_snapshot.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime-undo/schema/move_snapshot.hpp"
#include "runtime-undo/schema/space_snapshot.hpp"
#include "runtime/schema/header.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"

#include <cstdint>
#include <vector>

namespace serakki::runtime::undo {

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
    std::vector<serakki::runtime::Header> headers;
    std::vector<serakki::space::runtime::AtmosphereOverride> atmospheres;
    std::vector<ItemSnapshot> items;
    std::vector<SpaceSnapshot> spaces;
    std::vector<JobSnapshot> jobs;
    std::vector<MoveSnapshot> moves;
    std::vector<CounterSnapshot> counter_adds;
};

}
