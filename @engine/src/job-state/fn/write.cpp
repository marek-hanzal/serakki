#include "job-state/fn/write.hpp"
#include "config/schema/config.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/fn/capture.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/schema/jobs.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"

#include <memory>
#include <vector>

namespace serakki::job::state::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const JobState &job) {
        wire::writer::varint(writer, job.id);
        wire::writer::varint(writer, job.owner);
        wire::writer::varint(writer, job.recipe);
        wire::writer::varint(writer, job.duration_ms);
        wire::writer::varint(writer, job.remaining_ms);
    }

    void write(serakki::skb3::Writer &writer, const serakki::session::Session &session, serakki::slot::Slot job_slot) {
        write(
            writer,
            capture(session.jobs.rows[job_slot], session.items, session.config->recipes, session.header.job_timeline_ms)
        );
    }

} // namespace serakki::job::state::skb3
