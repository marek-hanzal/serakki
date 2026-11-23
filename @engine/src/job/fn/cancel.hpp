#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

#include <expected>

namespace serakki::record {
class Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::job {

/*
 * Cancels the admitted live Job and records its cancellation in the
 * caller's transaction. Paid material stays consumed. A hold returns the
 * owner identity before the Job changes.
 */
[[nodiscard]] std::expected<void, serakki::identity::Identity> cancel(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot job_slot
);

}
