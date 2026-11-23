#include "job-state/fn/write.hpp"

#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-writer/fn/write.hpp"
#include "recipe/schema/recipe.hpp"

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

void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, serakki::slot::Slot job_slot) {
    const auto &job = runtime.jobs()[job_slot];
    const serakki::uid::Uid production_uid = runtime.config().recipes.entries[job.recipe_idx].uid;
    write(
        writer, job.id, runtime.items().id(job.owner_slot), production_uid, job.duration_ms,
        runtime.job_remaining_ms(job_slot)
    );
}

}
