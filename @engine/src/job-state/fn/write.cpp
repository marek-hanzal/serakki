#include "job-state/fn/write.hpp"
#include "config/schema/config.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"

#include <memory>
#include <vector>

namespace serakki::job::state::skb3 {

    namespace wire = serakki::skb3;

    void write(
        serakki::skb3::Writer &writer,
        serakki::identity::Identity job_id,
        serakki::identity::Identity owner_item_id,
        serakki::uid::Uid production_uid,
        std::uint64_t duration_ms,
        std::uint64_t remaining_ms
    ) {
        wire::writer::varint(writer, job_id);
        wire::writer::varint(writer, owner_item_id);
        wire::writer::varint(writer, production_uid);
        wire::writer::varint(writer, duration_ms);
        wire::writer::varint(writer, remaining_ms);
    }

    void write(serakki::skb3::Writer &writer, const serakki::session::Session &session, serakki::slot::Slot job_slot) {
        const auto &job = session.jobs.rows[job_slot];
        const serakki::uid::Uid production_uid = session.config->recipes.entries[job.recipe_idx].uid;
        write(
            writer,
            job.id,
            session.items.ids[job.owner_slot],
            production_uid,
            job.duration_ms,
            serakki::job::remaining(session.jobs, session.header.job_timeline_ms, job_slot)
        );
    }

} // namespace serakki::job::state::skb3
