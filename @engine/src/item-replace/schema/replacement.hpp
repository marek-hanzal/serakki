#pragma once

#include "counter-runtime/schema/counter_runtime.hpp"
#include "identity/schema/identity.hpp"

#include <vector>

namespace serakki::item::replace {

    /*
     * The result of one successful Replace, kept while the executor applies
     * the rest of that Outcome. Counter Transfer uses it to address the exact
     * successor and read the original Item's Counters.
     */
    struct Replacement {
        /* Retired Item that a later Transfer must name as its source. */
        serakki::identity::Identity source_id = 0;

        /* Item created by this Replace, looked up again when Transfer runs. */
        serakki::identity::Identity successor_id = 0;

        /* Values and limits captured immediately before the source retires. */
        std::vector<serakki::counter::runtime::CounterRuntime> source_counters;
    };

} // namespace serakki::item::replace
