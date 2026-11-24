#include "job-state/fn/read.hpp"

#include "job-state/schema/job_state.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

namespace serakki::job::state::skb3 {

    namespace wire = serakki::skb3;

    JobState read(serakki::skb3::Reader &reader) {
        const JobState job{
            .id = wire::reader::safe_int(reader, true),
            .owner = wire::reader::safe_int(reader, true),
            .recipe = wire::reader::uid(reader),
            .duration_ms = wire::reader::safe_int(reader, false),
            .remaining_ms = wire::reader::safe_int(reader, false),
        };
        if (reader.failed) {
            wire::reader::require_complete(reader);
        }
        return job;
    }

} // namespace serakki::job::state::skb3
