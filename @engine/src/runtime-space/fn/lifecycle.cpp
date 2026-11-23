#include "runtime/service/runtime.hpp"
#include "config/schema/config.hpp"
#include "group/schema/catalog.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "space/schema/inventory_list.hpp"
#include "space-address/fn/find.hpp"
#include "space/fn/link.hpp"
#include "atmosphere/fn/link.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "runtime-undo/schema/space_snapshot.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/erase.hpp"
#include "space-address/fn/insert_or_assign.hpp"
#include "space-address/schema/key.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/placement.hpp"
#include "uid/schema/uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::space::record::ResetRecord;
using serakki::uid::Uid;

Slot Runtime::import_space(Identity id, Identity owner_id, Uid creating_def, DefIdx active_def) {
    Slot slot = kNoSlot;
    if (!spaces_.free_slots.empty()) {
        slot = spaces_.free_slots.back();
        spaces_.free_slots.pop_back();
    } else {
        slot = static_cast<Slot>(spaces_.rows.size());
        spaces_.rows.emplace_back();
    }
    auto &sp = spaces_.rows[slot];
    sp.id = id;
    sp.owner_id = owner_id;
    sp.creating_def = creating_def;
    sp.active_def = active_def;
    sp.alive = true;
    sp.prev_space = kNoSlot;
    sp.next_space = kNoSlot;
    sp.owner_prev = kNoSlot;
    sp.owner_next = kNoSlot;
    sp.item_head = kNoSlot;
    sp.item_tail = kNoSlot;
    sp.item_count = 0;
    sp.occupied_rows.fill(0);
    sp.atmosphere = {};
    sp.atmosphere_prev = kNoSlot;
    sp.atmosphere_next = kNoSlot;
    sp.transition_prev = kNoSlot;
    sp.transition_next = kNoSlot;
    sp.count_by_item.assign(config_.items.entries.size(), 0);
    sp.count_by_group.assign(config_.groups.uids.size(), 0);

    const auto &def = config_.spaces.entries[active_def];
    sp.width = def.width;
    sp.height = def.height;
    const std::size_t ncells = static_cast<std::size_t>(def.width) * def.height;
    sp.cells.assign(ncells, kNoSlot);
    sp.cell_defs.assign(ncells, kNoDef);
    sp.empty_count = static_cast<std::uint32_t>(def.enabled_cells.size());

    serakki::space::link(spaces_, slot, spaces_.tail, kNoSlot);
    if (owner_id != 0) {
        const auto *list = spaces_.by_owner.find(owner_id);
        serakki::space::link_owned(spaces_, slot, list ? list->tail : kNoSlot, kNoSlot);
    }
    spaces_.by_id.insert_or_assign(id, slot);
    serakki::space::address::insert_or_assign(spaces_.by_address, {owner_id, creating_def}, slot);
    ++spaces_.live_count;
    return slot;
}

Slot Runtime::create_space(Identity owner_id, Uid creating_def, DefIdx active_def) {
    const Identity id = next_identity();
    const Slot slot = import_space(id, owner_id, creating_def, active_def);
    undo::Entry e{};
    e.op = undo::Operation::create_space;
    e.slot = slot;
    e.p.snap.idx = undo::kNoSnapshot;
    log_entry(e);
    dirty_ = true;
    return slot;
}

void Runtime::populate_space_initial(Slot space_slot) {
    const auto &definition = config_.spaces.entries[spaces_.rows[space_slot].active_def];
    for (const auto &placement : definition.initial_board) {
        (void)spawn_item(placement.item_index, space_slot, placement.x, placement.y);
    }
}

Slot Runtime::ensure_global_space(DefIdx def_idx, serakki::record::Records *records) {
    const Uid uid = config_.spaces.entries[def_idx].uid;
    const Slot existing = serakki::space::address::find(spaces_.by_address, {0, uid});
    if (existing != kNoSlot) return existing;
    const Slot s = create_space(0, uid, def_idx);
    populate_space_initial(s);
    if (records) serakki::record::append(*records, ResetRecord{spaces_.rows[s].id, uid, true});
    return s;
}

Slot Runtime::ensure_inventory_space(Identity owner_id, DefIdx def_idx, serakki::record::Records *records) {
    const Uid uid = config_.spaces.entries[def_idx].uid;
    const Slot existing = serakki::space::address::find(spaces_.by_address, {owner_id, uid});
    if (existing != kNoSlot) return existing;
    const Slot s = create_space(owner_id, uid, def_idx);
    populate_space_initial(s);
    if (const Slot owner_slot = serakki::item::find(items_, owner_id); owner_slot != kNoSlot) {
        (void)revise_item(owner_slot);
    }
    if (records) serakki::record::append(*records, ResetRecord{spaces_.rows[s].id, uid, true});
    return s;
}

undo::SpaceSnapshot Runtime::snapshot_space_for_undo(Slot space_slot) const {
    const auto &sp = spaces_.rows[space_slot];
    return {
        space_slot,
        sp.id,
        sp.owner_id,
        sp.creating_def,
        sp.active_def,
        sp.prev_space,
        sp.next_space,
        sp.owner_prev,
        sp.owner_next,
        sp.atmosphere,
        sp.atmosphere_prev,
        sp.atmosphere_next,
    };
}

void Runtime::destroy_space_leaf(Slot space_slot, bool defer_free) {
    auto &sp = spaces_.rows[space_slot];
    if (sp.atmosphere.from_uid != 0) serakki::atmosphere::unlink_transition(spaces_, space_slot);
    if (sp.atmosphere.present) serakki::atmosphere::unlink_override(spaces_, space_slot);
    spaces_.by_id.erase(sp.id);
    serakki::space::address::erase(spaces_.by_address, {sp.owner_id, sp.creating_def});
    serakki::space::unlink_owned(spaces_, space_slot);
    serakki::space::unlink(spaces_, space_slot);
    sp.alive = false;
    sp.atmosphere = {};
    --spaces_.live_count;
    if (journal_.transaction_depth > 0) {
        if (defer_free) spaces_.deferred_free.push_back(space_slot);
    } else {
        spaces_.free_slots.push_back(space_slot);
    }
}

void Runtime::restore_space_from_snap(const undo::SpaceSnapshot &snap) {
    auto &sp = spaces_.rows[snap.slot];
    sp.id = snap.id;
    sp.owner_id = snap.owner_id;
    sp.creating_def = snap.creating_def;
    sp.active_def = snap.active_def;
    sp.alive = true;
    sp.item_head = kNoSlot;
    sp.item_tail = kNoSlot;
    sp.item_count = 0;
    sp.count_by_item.assign(config_.items.entries.size(), 0);
    sp.count_by_group.assign(config_.groups.uids.size(), 0);
    rebuild_space_grid(snap.slot);
    serakki::space::link(spaces_, snap.slot, snap.prev_space, snap.next_space);
    serakki::space::link_owned(spaces_, snap.slot, snap.owner_prev, snap.owner_next);
    spaces_.by_id.insert_or_assign(sp.id, snap.slot);
    serakki::space::address::insert_or_assign(spaces_.by_address, {sp.owner_id, sp.creating_def}, snap.slot);
    sp.atmosphere = snap.atmosphere;
    if (sp.atmosphere.present) serakki::atmosphere::link_override(spaces_, snap.slot);
    if (sp.atmosphere.from_uid != 0) serakki::atmosphere::link_transition(spaces_, snap.slot);
    ++spaces_.live_count;
}

}
