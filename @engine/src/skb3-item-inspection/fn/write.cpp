#include "skb3-item-inspection/fn/write.hpp"

#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "skb3-writer/fn/write.hpp"

#include <unordered_set>
#include <vector>
#include <utility>

namespace serakki::skb3::item::inspection {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void write(Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity selected_item) {
    const auto &items = world.items();
    const Slot sel = items.find(selected_item);
    if (sel == kNoSlot) {
        writer::u8(writer, 1);
        return;
    }
    std::unordered_set<Identity> roots{selected_item};
    const auto &spaces = world.spaces();
    bool added = true;
    while (added) {
        added = false;
        for (Slot sp = spaces.first(); sp != kNoSlot; sp = spaces.next(sp)) {
            if (roots.contains(spaces[sp].owner_id)) {
                for (Slot it = world.first_space_item(sp); it != kNoSlot; it = world.next_space_item(it)) {
                    added = roots.insert(items.id(it)).second || added;
                }
            }
        }
    }
    writer::u8(writer, 2);
    serakki::skb3::item::state::write(writer, world, sel, true);
    writer::varint(writer, roots.size() - 1);
    for (Slot item_slot = items.first(); item_slot != kNoSlot; item_slot = items.next(item_slot)) {
        if (items.id(item_slot) != selected_item && roots.contains(items.id(item_slot))) {
            serakki::skb3::item::state::write(writer, world, item_slot, true);
        }
    }
    const auto &jobs = world.jobs();
    std::vector<Slot> matched_jobs;
    for (Slot jb = jobs.first(); jb != kNoSlot; jb = jobs.next(jb)) {
        if (roots.contains(items.id(jobs[jb].owner_slot))) matched_jobs.push_back(jb);
    }
    writer::varint(writer, matched_jobs.size());
    for (Slot job_slot : matched_jobs) serakki::skb3::job::state::write(writer, world, job_slot);

    std::vector<Slot> matched_spaces;
    for (Slot sp = spaces.first(); sp != kNoSlot; sp = spaces.next(sp)) {
        if (roots.contains(spaces[sp].owner_id)) matched_spaces.push_back(sp);
    }
    writer::varint(writer, matched_spaces.size());
    for (Slot sp : matched_spaces) {
        const auto &row = spaces[sp];
        writer::varint(writer, row.owner_id);
        writer::varint(writer, row.creating_def);
        writer::varint(writer, row.id);
        writer::varint(writer, world.config().space(row.active_def).uid);
    }
}

}
