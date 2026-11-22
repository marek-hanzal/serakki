#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::runtime {

using serakki::identity::Identity;
using serakki::slot::Slot;

Identity Runtime::revise_item(Slot item_slot) {
    const Identity next = next_identity();
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_rev;
        entry.slot = item_slot;
        entry.p.u64.a = items_.revisions[item_slot];
        journal_.entries.push_back(entry);
    }
    items_.revisions[item_slot] = next;
    dirty_ = true;
    return next;
}

Identity Runtime::hold_item(Slot item_slot) {
    const Identity h = next_identity();
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_hold;
        entry.slot = item_slot;
        entry.p.u64.a = items_.holds[item_slot];
        journal_.entries.push_back(entry);
    }
    items_.holds[item_slot] = h;
    dirty_ = true;
    return h;
}

void Runtime::release_hold(Slot item_slot) {
    if (items_.holds[item_slot] == 0) return;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_hold;
        entry.slot = item_slot;
        entry.p.u64.a = items_.holds[item_slot];
        journal_.entries.push_back(entry);
    }
    items_.holds[item_slot] = 0;
    dirty_ = true;
}

}
