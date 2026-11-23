#pragma once

#include <cstdint>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::interaction {

struct Pending;
struct State;

/*
 * Schedules retirement and releases the hold of the exact active
 * gesture in the caller's transaction. Session finalizes retirement
 * after that transaction settles.
 */
void cancel(serakki::runtime::Runtime &runtime, const State &state, Pending &pending, std::uint64_t interaction_id);

}
