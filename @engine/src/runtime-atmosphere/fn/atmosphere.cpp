#include "runtime/service/runtime.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace serakki::runtime {

using neon::Clock;
using neon::DefIdx;
using neon::DefRef;
using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::uid::Uid;

serakki::slot::Slot Runtime::first_atmosphere_space() const noexcept {
    return spaces_.atmosphere_head;
}

serakki::slot::Slot Runtime::next_atmosphere_space(serakki::slot::Slot s) const noexcept {
    return spaces_.rows[s].atmosphere_next;
}

DefRef Runtime::effective_atmosphere(Slot space_slot) const noexcept {
    const auto &sp = spaces_.rows[space_slot];
    if (sp.atmosphere.present) {
        return {config_.atmosphere(sp.atmosphere.target_idx).uid, sp.atmosphere.target_idx};
    }
    return config_.space(sp.active_def).atmosphere;
}

void Runtime::link_atmosphere_order(Slot s) {
    const Identity id = spaces_.rows[s].id;
    Slot prev = spaces_.atmosphere_tail;
    Slot next = kNoSlot;
    if (id < UINT32_MAX) {
        prev = spaces_.numeric_atmosphere_tail;
        if (prev != kNoSlot && spaces_.rows[prev].id > id) {
            next = spaces_.atmosphere_head;
            while (next != kNoSlot && spaces_.rows[next].id < UINT32_MAX && spaces_.rows[next].id < id) {
                next = spaces_.rows[next].atmosphere_next;
            }
            prev = (next == kNoSlot) ? spaces_.atmosphere_tail : spaces_.rows[next].atmosphere_prev;
        } else {
            next = (prev == kNoSlot) ? spaces_.atmosphere_head : spaces_.rows[prev].atmosphere_next;
        }
        if (next == kNoSlot || spaces_.rows[next].id >= UINT32_MAX) spaces_.numeric_atmosphere_tail = s;
    }
    spaces_.rows[s].atmosphere_prev = prev;
    spaces_.rows[s].atmosphere_next = next;
    if (prev == kNoSlot)
        spaces_.atmosphere_head = s;
    else
        spaces_.rows[prev].atmosphere_next = s;
    if (next == kNoSlot)
        spaces_.atmosphere_tail = s;
    else
        spaces_.rows[next].atmosphere_prev = s;
}

void Runtime::unlink_atmosphere_order(Slot s) {
    const Slot prev = spaces_.rows[s].atmosphere_prev;
    const Slot next = spaces_.rows[s].atmosphere_next;
    if (prev == kNoSlot)
        spaces_.atmosphere_head = next;
    else
        spaces_.rows[prev].atmosphere_next = next;
    if (next == kNoSlot)
        spaces_.atmosphere_tail = prev;
    else
        spaces_.rows[next].atmosphere_prev = prev;
    if (spaces_.numeric_atmosphere_tail == s) {
        spaces_.numeric_atmosphere_tail = (prev != kNoSlot && spaces_.rows[prev].id < UINT32_MAX) ? prev : kNoSlot;
    }
    spaces_.rows[s].atmosphere_prev = kNoSlot;
    spaces_.rows[s].atmosphere_next = kNoSlot;
}

void Runtime::link_transition_list(Slot s) {
    spaces_.rows[s].transition_prev = spaces_.transition_tail;
    spaces_.rows[s].transition_next = kNoSlot;
    if (spaces_.transition_tail == kNoSlot)
        spaces_.transition_head = s;
    else
        spaces_.rows[spaces_.transition_tail].transition_next = s;
    spaces_.transition_tail = s;
}

void Runtime::unlink_transition_list(Slot s) {
    const Slot prev = spaces_.rows[s].transition_prev;
    const Slot next = spaces_.rows[s].transition_next;
    if (prev == kNoSlot)
        spaces_.transition_head = next;
    else
        spaces_.rows[prev].transition_next = next;
    if (next == kNoSlot)
        spaces_.transition_tail = prev;
    else
        spaces_.rows[next].transition_prev = prev;
    spaces_.rows[s].transition_prev = kNoSlot;
    spaces_.rows[s].transition_next = kNoSlot;
}

void Runtime::install_atmosphere(
    Slot space_slot,
    DefIdx target_idx,
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
) {
    auto &sp = spaces_.rows[space_slot];
    const serakki::space::runtime::AtmosphereOverride old = sp.atmosphere;
    serakki::space::runtime::AtmosphereOverride next{};
    next.present = true;
    next.target_idx = target_idx;
    if (transition) {
        next.from_uid = transition->from_uid;
        next.duration_ms = transition->duration_ms;
        next.elapsed_ms = transition->elapsed_ms;
    }

    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto idx = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
        journal_.atmospheres.push_back(old);
        undo::Entry e{};
        e.op = undo::Operation::space_atmosphere;
        e.slot = space_slot;
        e.p.snap.idx = idx;
        journal_.entries.push_back(e);
    }

    if (!old.present) link_atmosphere_order(space_slot);
    if (old.from_uid == 0 && next.from_uid != 0)
        link_transition_list(space_slot);
    else if (old.from_uid != 0 && next.from_uid == 0)
        unlink_transition_list(space_slot);
    sp.atmosphere = next;
    set_has_atmosphere_map(true);
}

void Runtime::select_atmosphere(Identity space_id, Uid target_uid, serakki::time::Milliseconds duration_ms) {
    auto fail = [&](const char *reason) {
        return Failure(
            WireErrorCode::atmosphere_transition,
            {{FailureField::space, space_id},
             {FailureField::atmosphere_uid, target_uid},
             {FailureField::reason, reason}},
            "Atmosphere transition cannot resolve its context."
        );
    };
    const DefIdx target_idx = config_.find_atmosphere(target_uid);
    if (target_idx == kNoDef) throw fail("missing-atmosphere");
    const Slot sp_slot = find_space(space_id);
    if (sp_slot == kNoSlot) throw fail("missing-space");
    const DefRef prev = effective_atmosphere(sp_slot);
    if (prev.uid == 0) throw fail("missing-atmosphere");
    if (prev.uid == target_uid) return;
    if (duration_ms > Clock::kDayMs)
        throw Failure(WireErrorCode::invalid_runtime, "Atmosphere duration is invalid.");
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
    if (duration_ms != 0) {
        transition = serakki::atmosphere::state::AtmosphereTransitionState{
            prev.uid, static_cast<std::uint32_t>(duration_ms), 0,
        };
    }
    install_atmosphere(sp_slot, target_idx, transition);
    dirty_ = true;
}

void Runtime::clear_atmosphere(Slot space_slot) {
    auto &sp = spaces_.rows[space_slot];
    if (!sp.atmosphere.present) return;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto idx = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
        journal_.atmospheres.push_back(sp.atmosphere);
        undo::Entry e{};
        e.op = undo::Operation::space_atmosphere;
        e.slot = space_slot;
        e.p.snap.idx = idx;
        journal_.entries.push_back(e);
    }
    if (sp.atmosphere.from_uid != 0) unlink_transition_list(space_slot);
    unlink_atmosphere_order(space_slot);
    sp.atmosphere = {};
    dirty_ = true;
}

void Runtime::advance_atmospheres(Identity step_cutoff) {
    for (Slot s = spaces_.transition_head; s != kNoSlot;) {
        const Slot next = spaces_.rows[s].transition_next;
        if (spaces_.rows[s].id <= step_cutoff) {
            const serakki::space::runtime::AtmosphereOverride old = spaces_.rows[s].atmosphere;
            const auto elapsed_ms = old.elapsed_ms + Clock::kGameMsPerStep;
            if (journal_.transaction_depth > 0 && !journal_.applying) {
                const auto idx = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
                journal_.atmospheres.push_back(old);
                undo::Entry e{};
                e.op = undo::Operation::space_atmosphere;
                e.slot = s;
                e.p.snap.idx = idx;
                journal_.entries.push_back(e);
            }
            if (elapsed_ms >= old.duration_ms) {
                spaces_.rows[s].atmosphere.from_uid = 0;
                spaces_.rows[s].atmosphere.duration_ms = 0;
                spaces_.rows[s].atmosphere.elapsed_ms = 0;
                unlink_transition_list(s);
            } else {
                spaces_.rows[s].atmosphere.elapsed_ms = elapsed_ms;
            }
            dirty_ = true;
        }
        s = next;
    }
}

}
