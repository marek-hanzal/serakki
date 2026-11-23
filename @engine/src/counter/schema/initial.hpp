#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/def_ref.hpp"

namespace serakki::counter {

/*
 * One admitted Counter on an Item definition. Every new instance of the
 * Item starts with a copy of this Counter's value and effective limits.
 */
struct Initial {
    /* Authored UID and resolved catalog index used to identify the live Counter. */
    neon::DefRef counter{};

    /* State copied into the Item at spawn. */
    serakki::counter::state::CounterState state{};
};

}
