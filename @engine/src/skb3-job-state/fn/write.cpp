#include "skb3-job-state/fn/write.hpp"

#include "config/config.hpp"
#include "config/config_types.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "protocol/skb3_writer.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"

namespace serakki::skb3::job::state {

void write(
    neon::Skb3Writer &writer,
    serakki::identity::Identity job_id,
    serakki::identity::Identity owner_item_id,
    serakki::uid::Uid production_uid,
    std::uint64_t duration_ms,
    std::uint64_t remaining_ms
) {
    writer.varint(job_id);
    writer.varint(owner_item_id);
    writer.varint(production_uid);
    writer.varint(duration_ms);
    writer.varint(remaining_ms);
}

void write(neon::Skb3Writer &writer, const serakki::runtime::Runtime &runtime, serakki::slot::Slot job_slot) {
    const auto &job = runtime.jobs()[job_slot];
    const serakki::uid::Uid production_uid = runtime.config().recipe(job.recipe_idx).uid;
    write(
        writer, job.id, runtime.items().id(job.owner_slot), production_uid, job.duration_ms,
        runtime.job_remaining_ms(job_slot)
    );
}

}
