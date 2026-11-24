#include "space/fn/lifecycle.hpp"

#include "atmosphere/fn/link.hpp"
#include "board-index/fn/edit.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/fn/find.hpp"
#include "group/schema/catalog.hpp"
#include "identity/fn/issue.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/revise.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/erase.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/fn/insert_or_assign.hpp"
#include "space-address/schema/key.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/link.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/inventory_list.hpp"
#include "space/schema/placement.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"
#include "undo/schema/space_snapshot.hpp"

#include <memory>
#include <vector>

namespace serakki::space {

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::space::record::ResetRecord;
    using serakki::uid::Uid;

    Slot insert(
        serakki::session::Session &session,
        Identity id,
        Identity owner_id,
        Uid creating_def,
        definition::Index active_def
    ) {
        Slot slot = kNoSlot;
        if (!session.spaces.free_slots.empty()) {
            slot = session.spaces.free_slots.back();
            session.spaces.free_slots.pop_back();
        } else {
            slot = static_cast<Slot>(session.spaces.rows.size());
            session.spaces.rows.emplace_back();
        }
        auto &sp = session.spaces.rows[slot];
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
        sp.atmosphere = {};
        sp.atmosphere_prev = kNoSlot;
        sp.atmosphere_next = kNoSlot;
        sp.transition_prev = kNoSlot;
        sp.transition_next = kNoSlot;
        sp.count_by_item.assign(session.config->items.entries.size(), 0);
        sp.count_by_group.assign(session.config->groups.uids.size(), 0);

        serakki::board::index::rebuild(session.spaces, session.items, session.config->spaces, slot);

        serakki::space::link(session.spaces, slot, session.spaces.tail, kNoSlot);
        if (owner_id != 0) {
            const auto *list = flat_map::find(session.spaces.by_owner, owner_id);
            serakki::space::link_owned(session.spaces, slot, list ? list->tail : kNoSlot, kNoSlot);
        }
        flat_map::insert_or_assign(session.spaces.by_id, id, slot);
        serakki::space::address::insert_or_assign(session.spaces.by_address, {owner_id, creating_def}, slot);
        ++session.spaces.live_count;
        return slot;
    }

    namespace {

        /* Installation and identity issuance are separate so restore can use the saved identity. */
        Slot create(
            serakki::session::Session &session,
            Identity owner_id,
            Uid creating_def,
            definition::Index active_def
        ) {
            const Identity id = serakki::identity::issue(session.identity_cursor);
            const Slot slot = serakki::space::insert(session, id, owner_id, creating_def, active_def);
            serakki::undo::log(
                session.journal,
                undo::Entry{
                    .operation = undo::Operation::create_space,
                    .slot = slot,
                    .payload = {.snapshot_index = undo::kNoSnapshot},
                }
            );
            session.dirty = true;
            return slot;
        }

    } // namespace

    void populate(serakki::session::Session &session, Slot space_slot) {
        const auto &definition = session.config->spaces.entries[session.spaces.rows[space_slot].active_def];
        for (const auto &placement : definition.initial_board) {
            (void)serakki::item::create(session, placement.item_index, space_slot, placement.x, placement.y);
        }
    }

    Slot ensure_global(
        serakki::session::Session &session,
        definition::Index def_idx,
        serakki::record::Records *records
    ) {
        const Uid uid = session.config->spaces.entries[def_idx].uid;
        const Slot existing = serakki::space::address::find(session.spaces.by_address, {0, uid});
        if (existing != kNoSlot) {
            return existing;
        }
        const Slot s = create(session, 0, uid, def_idx);
        serakki::space::populate(session, s);
        if (records) {
            serakki::record::append(*records, ResetRecord{session.spaces.rows[s].id, uid, true});
        }
        return s;
    }

    Slot ensure_inventory(
        serakki::session::Session &session,
        Identity owner_id,
        definition::Index def_idx,
        serakki::record::Records *records
    ) {
        const Uid uid = session.config->spaces.entries[def_idx].uid;
        const Slot existing = serakki::space::address::find(session.spaces.by_address, {owner_id, uid});
        if (existing != kNoSlot) {
            return existing;
        }
        const Slot s = create(session, owner_id, uid, def_idx);
        serakki::space::populate(session, s);
        if (const Slot owner_slot = serakki::item::find(session.items, owner_id); owner_slot != kNoSlot) {
            (void)serakki::item::revise(session, owner_slot);
        }
        if (records) {
            serakki::record::append(*records, ResetRecord{session.spaces.rows[s].id, uid, true});
        }
        return s;
    }

    undo::SpaceSnapshot snapshot(const serakki::space::Spaces &spaces, Slot space_slot) {
        const auto &sp = spaces.rows[space_slot];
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

    void erase(serakki::session::Session &session, Slot space_slot, bool defer_free) {
        auto &sp = session.spaces.rows[space_slot];
        if (sp.atmosphere.from_uid != 0) {
            serakki::atmosphere::unlink_transition(session.spaces, space_slot);
        }
        if (sp.atmosphere.present) {
            serakki::atmosphere::unlink_override(session.spaces, space_slot);
        }
        flat_map::erase(session.spaces.by_id, sp.id);
        serakki::space::address::erase(session.spaces.by_address, {sp.owner_id, sp.creating_def});
        serakki::space::unlink_owned(session.spaces, space_slot);
        serakki::space::unlink(session.spaces, space_slot);
        sp.alive = false;
        sp.atmosphere = {};
        --session.spaces.live_count;
        if (session.journal.transaction_depth > 0) {
            if (defer_free) {
                session.spaces.deferred_free.push_back(space_slot);
            }
        } else {
            session.spaces.free_slots.push_back(space_slot);
        }
    }

    void restore(serakki::session::Session &session, const undo::SpaceSnapshot &snap) {
        auto &sp = session.spaces.rows[snap.slot];
        sp.id = snap.id;
        sp.owner_id = snap.owner_id;
        sp.creating_def = snap.creating_def;
        sp.active_def = snap.active_def;
        sp.alive = true;
        sp.item_head = kNoSlot;
        sp.item_tail = kNoSlot;
        sp.item_count = 0;
        sp.count_by_item.assign(session.config->items.entries.size(), 0);
        sp.count_by_group.assign(session.config->groups.uids.size(), 0);
        serakki::board::index::rebuild(session.spaces, session.items, session.config->spaces, snap.slot);
        serakki::space::link(session.spaces, snap.slot, snap.prev_space, snap.next_space);
        serakki::space::link_owned(session.spaces, snap.slot, snap.owner_prev, snap.owner_next);
        flat_map::insert_or_assign(session.spaces.by_id, sp.id, snap.slot);
        serakki::space::address::insert_or_assign(session.spaces.by_address, {sp.owner_id, sp.creating_def}, snap.slot);
        sp.atmosphere = snap.atmosphere;
        if (sp.atmosphere.present) {
            serakki::atmosphere::link_override(session.spaces, snap.slot);
        }
        if (sp.atmosphere.from_uid != 0) {
            serakki::atmosphere::link_transition(session.spaces, snap.slot);
        }
        ++session.spaces.live_count;
    }

} // namespace serakki::space
