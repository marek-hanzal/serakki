#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::job::state::skb3 {

/*
 * Appends the captured Job ID, owner Item ID, Production line UID, total
 * duration and remaining work. Both times are simulation milliseconds.
 * A command reply supplies its capture so the payload describes the Job
 * at the point when the operation produced it.
 */
void write(
    serakki::skb3::Writer &writer,
    serakki::identity::Identity job_id,
    serakki::identity::Identity owner_item_id,
    serakki::uid::Uid production_uid,
    std::uint64_t duration_ms,
    std::uint64_t remaining_ms
);

/*
 * Appends the same JobState for a live slot in a checkpoint or Studio
 * inspection. Resolves the owner Item ID and Production line UID from
 * Runtime and Config and reads the remaining work at the time of the query.
 */
void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, serakki::slot::Slot job_slot);

}
