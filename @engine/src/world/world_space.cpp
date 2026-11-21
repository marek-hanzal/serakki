// long-file: 636 lines; the Space writers keep geometry, occupancy, owned-space index, atmosphere and navigation bound to the same live instance.
#include "world/world.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "error/failure.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "world/receipts.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <algorithm>
#include <cmath>
#include <array>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;

DefRef World::effective_atmosphere(Slot space_slot) const noexcept {
    const auto &sp = spaces_[space_slot];
    if (sp.atmo.present) {
        return {cfg_.atmosphere(sp.atmo.target_idx).uid, sp.atmo.target_idx};
    }
    return cfg_.space(sp.active_def).atmosphere;
}

Slot World::occupant_at(Slot space_slot, std::uint64_t x, std::uint64_t y) const noexcept {
    const auto &sp = spaces_[space_slot];
    if (sp.board_indexed) {
        if (x >= sp.width || y >= sp.height) return kNoSlot;
        return sp.cells[static_cast<std::size_t>(y) * sp.width + x];
    }
    for (Slot s = sp.item_head; s != kNoSlot; s = item_space_next_[s]) {
        if (item_loc_[s].x == x && item_loc_[s].y == y) return s;
    }
    return kNoSlot;
}

bool World::cell_matches(Slot space_slot, std::uint64_t x, std::uint64_t y, const Selector &sel) const noexcept {
    const auto &sp = spaces_[space_slot];
    if (sp.board_indexed) {
        if (x >= sp.width || y >= sp.height) return false;
        const DefIdx def = sp.cell_defs[static_cast<std::size_t>(y) * sp.width + x];
        return def != kNoDef && cfg_.matches(def, sel);
    }
    for (Slot s = sp.item_head; s != kNoSlot; s = item_space_next_[s]) {
        if (item_loc_[s].x == x && item_loc_[s].y == y && cfg_.matches(item_def_[s], sel))
            return true;
    }
    return false;
}

void World::link_space_list(Slot s, Slot prev, Slot next) {
    spaces_[s].prev_space = prev;
    spaces_[s].next_space = next;
    if (prev == kNoSlot)
        space_head_ = s;
    else
        spaces_[prev].next_space = s;
    if (next == kNoSlot)
        space_tail_ = s;
    else
        spaces_[next].prev_space = s;
}

void World::unlink_space_list(Slot s) {
    const Slot prev = spaces_[s].prev_space;
    const Slot next = spaces_[s].next_space;
    if (prev == kNoSlot)
        space_head_ = next;
    else
        spaces_[prev].next_space = next;
    if (next == kNoSlot)
        space_tail_ = prev;
    else
        spaces_[next].prev_space = prev;
    spaces_[s].prev_space = kNoSlot;
    spaces_[s].next_space = kNoSlot;
}

void World::link_owner_space(Slot s, Slot prev, Slot next) {
    const Identity owner = spaces_[s].owner_id;
    if (owner == 0) return;
    spaces_[s].owner_prev = prev;
    spaces_[s].owner_next = next;
    auto *list = owned_spaces_by_owner_.find(owner);
    if (!list) {
        owned_spaces_by_owner_.insert_or_assign(owner, OwnedSpaceList{s, s});
        return;
    }
    if (prev == kNoSlot)
        list->head = s;
    else
        spaces_[prev].owner_next = s;
    if (next == kNoSlot)
        list->tail = s;
    else
        spaces_[next].owner_prev = s;
}

void World::unlink_owner_space(Slot s) {
    const Identity owner = spaces_[s].owner_id;
    if (owner == 0) return;
    const Slot prev = spaces_[s].owner_prev;
    const Slot next = spaces_[s].owner_next;
    if (auto *list = owned_spaces_by_owner_.find(owner)) {
        if (prev == kNoSlot)
            list->head = next;
        else
            spaces_[prev].owner_next = next;
        if (next == kNoSlot)
            list->tail = prev;
        else
            spaces_[next].owner_prev = prev;
        if (list->head == kNoSlot) owned_spaces_by_owner_.erase(owner);
    }
    spaces_[s].owner_prev = kNoSlot;
    spaces_[s].owner_next = kNoSlot;
}

void World::rebuild_space_grid(Slot space_slot) {
    auto &sp = spaces_[space_slot];
    const auto &def = cfg_.space(sp.active_def);
    sp.width = def.width;
    sp.height = def.height;
    sp.occupied_rows.fill(0);
    const std::size_t ncells = static_cast<std::size_t>(def.width) * def.height;
    sp.cells.assign(ncells, kNoSlot);
    sp.cell_defs.assign(ncells, kNoDef);
    sp.empty_count = static_cast<std::uint32_t>(def.enabled_cells.size());
    for (Slot s = sp.item_head; s != kNoSlot; s = item_space_next_[s]) {
        place_item_in_grid(s);
    }
}

Slot World::import_space(Identity id, Identity owner_id, Uid creating_def, DefIdx active_def, bool indexed) {
    Slot slot = kNoSlot;
    if (!free_space_slots_.empty()) {
        slot = free_space_slots_.back();
        free_space_slots_.pop_back();
    } else {
        slot = static_cast<Slot>(spaces_.size());
        spaces_.emplace_back();
    }
    auto &sp = spaces_[slot];
    sp.id = id;
    sp.owner_id = owner_id;
    sp.creating_def = creating_def;
    sp.active_def = active_def;
    sp.alive = true;
    sp.board_indexed = indexed;
    sp.prev_space = kNoSlot;
    sp.next_space = kNoSlot;
    sp.owner_prev = kNoSlot;
    sp.owner_next = kNoSlot;
    sp.item_head = kNoSlot;
    sp.item_tail = kNoSlot;
    sp.item_count = 0;
    sp.occupied_rows.fill(0);
    sp.atmo = {};
    sp.atmo_prev = kNoSlot;
    sp.atmo_next = kNoSlot;
    sp.trans_prev = kNoSlot;
    sp.trans_next = kNoSlot;
    sp.count_by_item.assign(cfg_.items().size(), 0);
    sp.count_by_group.assign(cfg_.group_uids().size(), 0);

    const auto &def = cfg_.space(active_def);
    sp.width = def.width;
    sp.height = def.height;
    const std::size_t ncells = static_cast<std::size_t>(def.width) * def.height;
    sp.cells.assign(ncells, kNoSlot);
    sp.cell_defs.assign(ncells, kNoDef);
    sp.empty_count = static_cast<std::uint32_t>(def.enabled_cells.size());

    link_space_list(slot, space_tail_, kNoSlot);
    if (owner_id != 0) {
        const auto *list = owned_spaces_by_owner_.find(owner_id);
        link_owner_space(slot, list ? list->tail : kNoSlot, kNoSlot);
    }
    space_by_id_.insert_or_assign(id, slot);
    space_by_addr_.insert_or_assign({owner_id, creating_def}, slot);
    ++space_count_;
    return slot;
}

Slot World::create_space(Identity owner_id, Uid creating_def, DefIdx active_def) {
    const Identity id = next_identity();
    const Slot slot = import_space(id, owner_id, creating_def, active_def, true);
    UndoEntry e{};
    e.op = UndoOp::create_space;
    e.slot = slot;
    e.p.snap.idx = kNoSnap;
    log_entry(e);
    dirty_ = true;
    return slot;
}

void World::populate_space_initial(Slot space_slot, ReceiptArena *, bool) {
    auto &sp = spaces_[space_slot];
    const auto &def = cfg_.space(sp.active_def);
    if (!def.initial_board_valid) {
        // Initial board may contain invalid/duplicate cells: defer location errors to admission validation.
        for (const auto &entry : def.initial_board) {
            if (!entry.item.found()) {
                throw Failure(
                    WireErrorCode::item_not_found,
                    {{FailureField::item_uid, entry.item.uid}},
                    "Initial Space Item definition is missing."
                );
            }
            if (!def.contains(entry.x, entry.y) || occupant_at(space_slot, entry.x, entry.y) != kNoSlot) {
                if (sp.board_indexed) {
                    log_entry({.op = UndoOp::space_index_mode, .slot = space_slot});
                    sp.board_indexed = false;
                }
                mark_needs_admission();
            }
            (void)spawn_item(entry.item.idx, space_slot, entry.x, entry.y);
        }
        return;
    }
    for (const auto &entry : def.initial_board) {
        (void)spawn_item(entry.item.idx, space_slot, entry.x, entry.y);
    }
}

Slot World::ensure_global_space(DefIdx def_idx, ReceiptArena *receipts) {
    const Uid uid = cfg_.space(def_idx).uid;
    const Slot existing = find_space_addr(0, uid);
    if (existing != kNoSlot) return existing;
    const Slot s = create_space(0, uid, def_idx);
    populate_space_initial(s, receipts, false);
    if (receipts) receipts->append(ResetReceipt{spaces_[s].id, uid, true});
    return s;
}

Slot World::ensure_inventory_space(Identity owner_id, DefIdx def_idx, ReceiptArena *receipts) {
    const Uid uid = cfg_.space(def_idx).uid;
    const Slot existing = find_space_addr(owner_id, uid);
    if (existing != kNoSlot) return existing;
    const Slot s = create_space(owner_id, uid, def_idx);
    populate_space_initial(s, receipts, false);
    if (const Slot owner_slot = find_item(owner_id); owner_slot != kNoSlot) {
        (void)revise_item(owner_slot);
    }
    if (receipts) receipts->append(ResetReceipt{spaces_[s].id, uid, true});
    return s;
}

void World::reset_space(Slot space_slot, DefIdx new_def_idx, ReceiptArena &receipts, Uid home_uid) {
    // 1. Destroy all items in this space (and recursively their inventories).
    // Roots directly on this board stay first in board order; descendants from owned inventories
    // follow sorted in World row order (`item_order_key_`).
    std::vector<Slot> to_destroy;
    for (Slot s = spaces_[space_slot].item_head; s != kNoSlot; s = item_space_next_[s]) {
        to_destroy.push_back(s);
    }
    RetireReport combined{};
    std::vector<std::pair<std::uint64_t, serakki::item::state::ItemState>> descendants;
    RetireReport sub{};
    for (Slot item_slot : to_destroy) {
        if (item_id_[item_slot] != 0) {
            sub.items.clear();
            sub.item_orders.clear();
            sub.aborted_jobs.clear();
            sub.evacuated_from = 0;
            sub.evacuated_to = 0;
            sub.evacuated_def = 0;
            retire_item_into(item_slot, sub, home_uid);
            if (sub.evacuated_from && !combined.evacuated_from) {
                combined.evacuated_from = sub.evacuated_from;
                combined.evacuated_to = sub.evacuated_to;
                combined.evacuated_def = sub.evacuated_def;
            }
            if (!sub.items.empty()) {
                combined.items.push_back(std::move(sub.items[0]));
                for (std::size_t i = 1; i < sub.items.size(); ++i) {
                    descendants.emplace_back(sub.item_orders[i], std::move(sub.items[i]));
                }
            }
        }
    }
    if (descendants.size() > 1) {
        std::ranges::sort(descendants, {}, &std::pair<std::uint64_t, serakki::item::state::ItemState>::first);
    }
    for (auto &d : descendants) combined.items.push_back(std::move(d.second));
    if (combined.evacuated_from) {
        receipts.append(NavReceipt{combined.evacuated_from, combined.evacuated_to, combined.evacuated_def});
    }
    for (auto &ci : combined.items) {
        const auto cap = receipts.store_capture(std::move(ci));
        receipts.append(RemoveReceipt{cap});
    }

    // 2. Clear atmosphere override.
    clear_atmosphere(space_slot);

    // 3. Replace active_def and rebuild grid.
    if (spaces_[space_slot].active_def != new_def_idx) {
        UndoEntry e{};
        e.op = UndoOp::space_active_def;
        e.slot = space_slot;
        e.p.snap.idx = spaces_[space_slot].active_def;
        log_entry(e);
        spaces_[space_slot].active_def = new_def_idx;
        rebuild_space_grid(space_slot);
    }

    // 4. Populate fresh initial items and record ResetReceipt.
    populate_space_initial(space_slot, &receipts, true);
    const Uid new_uid = cfg_.space(new_def_idx).uid;
    receipts.append(ResetReceipt{spaces_[space_slot].id, new_uid, false});
    dirty_ = true;
}

DestroyedSpaceSnap World::snapshot_space_for_undo(Slot space_slot) const {
    const auto &sp = spaces_[space_slot];
    return {
        space_slot,
        sp.id,
        sp.owner_id,
        sp.creating_def,
        sp.active_def,
        sp.board_indexed,
        sp.prev_space,
        sp.next_space,
        sp.owner_prev,
        sp.owner_next,
        sp.atmo,
        sp.atmo_prev,
        sp.atmo_next,
    };
}

void World::destroy_space_leaf(Slot space_slot, bool defer_free) {
    auto &sp = spaces_[space_slot];
    if (sp.atmo.from_uid != 0) unlink_trans_list(space_slot);
    if (sp.atmo.present) unlink_atmo_order(space_slot);
    space_by_id_.erase(sp.id);
    space_by_addr_.erase({sp.owner_id, sp.creating_def});
    unlink_owner_space(space_slot);
    unlink_space_list(space_slot);
    sp.alive = false;
    sp.atmo = {};
    --space_count_;
    if (tx_depth_ > 0) {
        if (defer_free) deferred_free_spaces_.push_back(space_slot);
    } else {
        free_space_slots_.push_back(space_slot);
    }
}

void World::restore_space_from_snap(const DestroyedSpaceSnap &snap) {
    auto &sp = spaces_[snap.slot];
    sp.id = snap.id;
    sp.owner_id = snap.owner_id;
    sp.creating_def = snap.creating_def;
    sp.active_def = snap.active_def;
    sp.board_indexed = snap.board_indexed;
    sp.alive = true;
    sp.item_head = kNoSlot;
    sp.item_tail = kNoSlot;
    sp.item_count = 0;
    sp.count_by_item.assign(cfg_.items().size(), 0);
    sp.count_by_group.assign(cfg_.group_uids().size(), 0);
    rebuild_space_grid(snap.slot);
    link_space_list(snap.slot, snap.prev_space, snap.next_space);
    link_owner_space(snap.slot, snap.owner_prev, snap.owner_next);
    space_by_id_.insert_or_assign(sp.id, snap.slot);
    space_by_addr_.insert_or_assign({sp.owner_id, sp.creating_def}, snap.slot);
    sp.atmo = snap.atmo;
    if (sp.atmo.present) link_atmo_order(snap.slot);
    if (sp.atmo.from_uid != 0) link_trans_list(snap.slot);
    ++space_count_;
}

void World::destroy_space_into(Slot space_slot, RetireReport &report, Uid home_uid) {
    SmallVec<Slot, 16> children;
    for (Slot s = spaces_[space_slot].item_head; s != kNoSlot; s = item_space_next_[s]) {
        children.push_back(s);
    }
    for (Slot item_slot : children) {
        if (item_id_[item_slot] != 0) {
            retire_item_into(item_slot, report, home_uid);
        }
    }

    const Identity destroyed_id = spaces_[space_slot].id;
    const Uid destroyed_def_uid = cfg_.space(spaces_[space_slot].active_def).uid;

    if (hdr_.previous_space == destroyed_id) set_previous_space(0);

    if (tx_depth_ > 0 && !rewinding_) {
        const auto snap_idx = static_cast<std::uint32_t>(undo_space_snaps_.size());
        undo_space_snaps_.push_back(snapshot_space_for_undo(space_slot));
        UndoEntry e{};
        e.op = UndoOp::destroy_space;
        e.slot = space_slot;
        e.p.snap.idx = snap_idx;
        log_entry(e);
    }
    destroy_space_leaf(space_slot, true);

    if (hdr_.current_space == destroyed_id) {
        const Slot home_slot = find_space_addr(0, home_uid);
        if (home_slot == kNoSlot) {
            throw Failure(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, home_uid}},
                "Home Space is missing during evacuation."
            );
        }
        const Identity home_id = spaces_[home_slot].id;
        set_current_space(home_id);
        if (!report.evacuated_from) {
            report.evacuated_from = destroyed_id;
            report.evacuated_to = home_id;
            report.evacuated_def = destroyed_def_uid;
        }
    }
    dirty_ = true;
}

// --- Atmosphere ordering & transitions ---

void World::link_atmo_order(Slot s) {
    const Identity id = spaces_[s].id;
    Slot prev = atmo_tail_;
    Slot next = kNoSlot;
    if (id < UINT32_MAX) {
        prev = atmo_num_tail_;
        if (prev != kNoSlot && spaces_[prev].id > id) {
            next = atmo_head_;
            while (next != kNoSlot && spaces_[next].id < UINT32_MAX && spaces_[next].id < id) {
                next = spaces_[next].atmo_next;
            }
            prev = (next == kNoSlot) ? atmo_tail_ : spaces_[next].atmo_prev;
        } else {
            next = (prev == kNoSlot) ? atmo_head_ : spaces_[prev].atmo_next;
        }
        if (next == kNoSlot || spaces_[next].id >= UINT32_MAX) atmo_num_tail_ = s;
    }
    spaces_[s].atmo_prev = prev;
    spaces_[s].atmo_next = next;
    if (prev == kNoSlot)
        atmo_head_ = s;
    else
        spaces_[prev].atmo_next = s;
    if (next == kNoSlot)
        atmo_tail_ = s;
    else
        spaces_[next].atmo_prev = s;
}

void World::unlink_atmo_order(Slot s) {
    const Slot prev = spaces_[s].atmo_prev;
    const Slot next = spaces_[s].atmo_next;
    if (prev == kNoSlot)
        atmo_head_ = next;
    else
        spaces_[prev].atmo_next = next;
    if (next == kNoSlot)
        atmo_tail_ = prev;
    else
        spaces_[next].atmo_prev = prev;
    if (atmo_num_tail_ == s) {
        atmo_num_tail_ = (prev != kNoSlot && spaces_[prev].id < UINT32_MAX) ? prev : kNoSlot;
    }
    spaces_[s].atmo_prev = kNoSlot;
    spaces_[s].atmo_next = kNoSlot;
}

void World::link_trans_list(Slot s) {
    spaces_[s].trans_prev = trans_tail_;
    spaces_[s].trans_next = kNoSlot;
    if (trans_tail_ == kNoSlot)
        trans_head_ = s;
    else
        spaces_[trans_tail_].trans_next = s;
    trans_tail_ = s;
}

void World::unlink_trans_list(Slot s) {
    const Slot prev = spaces_[s].trans_prev;
    const Slot next = spaces_[s].trans_next;
    if (prev == kNoSlot)
        trans_head_ = next;
    else
        spaces_[prev].trans_next = next;
    if (next == kNoSlot)
        trans_tail_ = prev;
    else
        spaces_[next].trans_prev = prev;
    spaces_[s].trans_prev = kNoSlot;
    spaces_[s].trans_next = kNoSlot;
}

void World::install_atmosphere(
    Slot space_slot,
    DefIdx target_idx,
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
) {
    auto &sp = spaces_[space_slot];
    const SpaceAtmoState old = sp.atmo;
    SpaceAtmoState next{};
    next.present = true;
    next.target_idx = target_idx;
    if (transition) {
        next.from_uid = transition->from_uid;
        next.duration = transition->duration;
        next.elapsed = transition->elapsed;
    }

    if (tx_depth_ > 0 && !rewinding_) {
        const auto idx = static_cast<std::uint32_t>(undo_atmos_.size());
        undo_atmos_.push_back(old);
        UndoEntry e{};
        e.op = UndoOp::space_atmo;
        e.slot = space_slot;
        e.p.snap.idx = idx;
        undo_log_.push_back(e);
    }

    if (!old.present) link_atmo_order(space_slot);
    if (old.from_uid == 0 && next.from_uid != 0)
        link_trans_list(space_slot);
    else if (old.from_uid != 0 && next.from_uid == 0)
        unlink_trans_list(space_slot);
    sp.atmo = next;
    set_has_atmosphere_map(true);
}

void World::select_atmosphere(Identity space_id, Uid target_uid, double duration) {
    auto fail = [&](const char *reason) {
        return Failure(
            WireErrorCode::atmosphere_transition,
            {{FailureField::space, space_id},
             {FailureField::atmosphere_uid, target_uid},
             {FailureField::reason, reason}},
            "Atmosphere transition cannot resolve its context."
        );
    };
    const DefIdx target_idx = cfg_.find_atmosphere(target_uid);
    if (target_idx == kNoDef) throw fail("missing-atmosphere");
    const Slot sp_slot = find_space(space_id);
    if (sp_slot == kNoSlot) throw fail("missing-space");
    const DefRef prev = effective_atmosphere(sp_slot);
    if (prev.uid == 0) throw fail("missing-atmosphere");
    if (prev.uid == target_uid) return;
    if (!std::isfinite(duration) || duration < 0.0 || duration > 1440.0)
        throw Failure(WireErrorCode::invalid_runtime, "Atmosphere duration is invalid.");
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
    if (duration != 0.0) {
        transition = serakki::atmosphere::state::AtmosphereTransitionState{prev.uid, duration, 0.0};
    }
    install_atmosphere(sp_slot, target_idx, transition);
    if (transition && !prev.found()) mark_needs_admission();
    dirty_ = true;
}

void World::clear_atmosphere(Slot space_slot) {
    auto &sp = spaces_[space_slot];
    if (!sp.atmo.present) return;
    if (tx_depth_ > 0 && !rewinding_) {
        const auto idx = static_cast<std::uint32_t>(undo_atmos_.size());
        undo_atmos_.push_back(sp.atmo);
        UndoEntry e{};
        e.op = UndoOp::space_atmo;
        e.slot = space_slot;
        e.p.snap.idx = idx;
        undo_log_.push_back(e);
    }
    if (sp.atmo.from_uid != 0) unlink_trans_list(space_slot);
    unlink_atmo_order(space_slot);
    sp.atmo = {};
    dirty_ = true;
}

void World::advance_atmospheres(Identity step_cutoff) {
    for (Slot s = trans_head_; s != kNoSlot;) {
        const Slot next = spaces_[s].trans_next;
        if (spaces_[s].id <= step_cutoff) {
            const SpaceAtmoState old = spaces_[s].atmo;
            const double scaled = (old.elapsed + 0.0375) * 10'000.0;
            const double fl = std::floor(scaled);
            const double elapsed = (scaled - fl < 0.5 ? fl : fl + 1.0) / 10'000.0;
            if (tx_depth_ > 0 && !rewinding_) {
                const auto idx = static_cast<std::uint32_t>(undo_atmos_.size());
                undo_atmos_.push_back(old);
                UndoEntry e{};
                e.op = UndoOp::space_atmo;
                e.slot = s;
                e.p.snap.idx = idx;
                undo_log_.push_back(e);
            }
            if (elapsed >= old.duration) {
                spaces_[s].atmo.from_uid = 0;
                spaces_[s].atmo.duration = 0.0;
                spaces_[s].atmo.elapsed = 0.0;
                unlink_trans_list(s);
            } else {
                spaces_[s].atmo.elapsed = elapsed;
            }
            dirty_ = true;
        }
        s = next;
    }
}

void World::settle_history(Identity original_current) {
    if (original_current != 0 && original_current != hdr_.current_space &&
        find_space(original_current) != kNoSlot) {
        set_previous_space(original_current);
    }
}

} // namespace neon
