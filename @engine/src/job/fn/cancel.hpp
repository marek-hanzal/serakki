#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::record {
class Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::job {

/*
 * Cancels the admitted live Job and records its cancellation in the
 * caller's transaction. Paid material stays consumed. A hold on the owner
 * refuses cancellation before the Job changes.
 */
void cancel(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot job_slot
);

}
