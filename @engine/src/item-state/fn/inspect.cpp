#include "item-state/fn/inspect.hpp"

#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "config/schema/config.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/schema/jobs.hpp"
#include "item-state/fn/write.hpp"
#include "job-state/fn/write.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "skb3-writer/fn/write.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <unordered_set>
#include <vector>
#include <utility>

namespace serakki::item::state::skb3 {

namespace wire = serakki::skb3;

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void inspect(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity selected_item) {
    const auto &items = world.items();
    const Slot sel = serakki::item::find(items, selected_item);
    if (sel == kNoSlot) {
        wire::writer::u8(writer, 1);
        return;
    }
    std::unordered_set<Identity> roots{selected_item};
    const auto &spaces = world.spaces();
    bool added = true;
    while (added) {
        added = false;
        for (Slot sp = spaces.head; sp != kNoSlot; sp = spaces.rows[sp].next_space) {
            if (roots.contains(spaces.rows[sp].owner_id)) {
                for (Slot it = world.first_space_item(sp); it != kNoSlot; it = world.next_space_item(it)) {
                    added = roots.insert(items.ids[it]).second || added;
                }
            }
        }
    }
    wire::writer::u8(writer, 2);
    serakki::item::state::skb3::write(writer, world, sel, true);
    wire::writer::varint(writer, roots.size() - 1);
    for (Slot item_slot = items.head; item_slot != kNoSlot; item_slot = items.next_in_order[item_slot]) {
        if (items.ids[item_slot] != selected_item && roots.contains(items.ids[item_slot])) {
            serakki::item::state::skb3::write(writer, world, item_slot, true);
        }
    }
    const auto &jobs = world.jobs();
    std::vector<Slot> matched_jobs;
    for (Slot jb = jobs.head; jb != kNoSlot; jb = jobs.rows[jb].next) {
        if (roots.contains(items.ids[jobs.rows[jb].owner_slot])) matched_jobs.push_back(jb);
    }
    wire::writer::varint(writer, matched_jobs.size());
    for (Slot job_slot : matched_jobs) serakki::job::state::skb3::write(writer, world, job_slot);

    std::vector<Slot> matched_spaces;
    for (Slot sp = spaces.head; sp != kNoSlot; sp = spaces.rows[sp].next_space) {
        if (roots.contains(spaces.rows[sp].owner_id)) matched_spaces.push_back(sp);
    }
    wire::writer::varint(writer, matched_spaces.size());
    for (Slot sp : matched_spaces) {
        const auto &row = spaces.rows[sp];
        wire::writer::varint(writer, row.owner_id);
        wire::writer::varint(writer, row.creating_def);
        wire::writer::varint(writer, row.id);
        wire::writer::varint(writer, world.config().spaces.entries[row.active_def].uid);
    }
}

}
