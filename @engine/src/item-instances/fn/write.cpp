#include "item-instances/fn/write.hpp"

#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space/fn/find.hpp"
#include "slot/schema/slot.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "item-instances/schema/filter.hpp"
#include "uid/schema/uid.hpp"
#include "board-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <algorithm>
#include <cstdint>
#include <functional>
#include <optional>
#include <unordered_set>
#include <vector>
#include <utility>

namespace serakki::item::instances::skb3 {

namespace wire = serakki::skb3;

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

using serakki::uid::Uid;

void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &world, const serakki::item::instances::Filter &filter) {
    const auto &items = world.items();
    std::unordered_set<Uid> def_set(filter.definitions.begin(), filter.definitions.end());
    std::vector<Slot> matched;
    std::vector<Identity> missing;

    auto accept = [&](Slot s) {
        const Uid uid = world.item_uid(s);
        if ((filter.definition && *filter.definition != uid) || (!def_set.empty() && !def_set.contains(uid))) return;
        matched.push_back(s);
    };

    if (!filter.items.empty()) {
        struct Ordered {
            std::uint64_t order;
            Slot slot;
        };
        std::vector<Ordered> found;
        found.reserve(filter.items.size());
        std::unordered_set<Identity> seen;
        for (Identity id : filter.items) {
            if (!seen.insert(id).second) continue;
            const Slot s = serakki::item::find(items, id);
            if (s == kNoSlot) {
                missing.push_back(id);
            } else if (!filter.space || items.locations[s].space == *filter.space) {
                found.push_back({items.order_keys[s], s});
            }
        }
        std::ranges::sort(found, {}, &Ordered::order);
        for (const auto &o : found) accept(o.slot);
    } else if (filter.space) {
        if (const Slot sp = serakki::space::find(world.spaces(), *filter.space); sp != kNoSlot) {
            for (Slot s = world.first_space_item(sp); s != kNoSlot; s = world.next_space_item(s)) accept(s);
        }
    } else {
        for (Slot item_slot = items.head; item_slot != kNoSlot; item_slot = items.next_in_order[item_slot]) {
            accept(item_slot);
        }
    }

    wire::writer::varint(writer, matched.size());
    for (Slot s : matched) {
        wire::writer::varint(writer, items.ids[s]);
        wire::writer::varint(writer, items.revisions[s]);
        wire::writer::varint(writer, world.item_uid(s));
        serakki::board::location::skb3::write(writer, items.locations[s]);
        const bool has_schedule = items.schedule_present[s];
        wire::writer::boolean(writer, has_schedule);
        if (has_schedule) {
            const auto &intervals = world.config().items.entries[items.definitions[s]].intervals;
            wire::writer::varint(writer, intervals.by_uid.size());
            for (std::uint32_t receipt_slot = 0; receipt_slot < intervals.by_uid.size(); ++receipt_slot) {
                const auto &interval = intervals.authored[intervals.by_uid[receipt_slot]];
                wire::writer::varint(writer, interval.uid);
                wire::writer::varint(writer, world.item_timer_remaining(s, receipt_slot));
            }
        }
    }
    wire::writer::varint(writer, missing.size());
    for (Identity id : missing) wire::writer::varint(writer, id);
}

}
