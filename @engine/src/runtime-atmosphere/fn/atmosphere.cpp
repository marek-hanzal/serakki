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

serakki::slot::Slot Runtime::next_atmosphere_space(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot].atmosphere_next;
}

DefRef Runtime::effective_atmosphere(Slot space_slot) const noexcept {
    const auto &space = spaces_.rows[space_slot];
    if (space.atmosphere.present) {
        return {config_.atmosphere(space.atmosphere.target_idx).uid, space.atmosphere.target_idx};
    }
    return config_.space(space.active_def).atmosphere;
}

void Runtime::link_atmosphere_order(Slot space_slot) {
    const Identity space_id = spaces_.rows[space_slot].id;
    Slot previous_slot = spaces_.atmosphere_tail;
    Slot next_slot = kNoSlot;
    if (space_id < UINT32_MAX) {
        previous_slot = spaces_.numeric_atmosphere_tail;
        if (previous_slot != kNoSlot && spaces_.rows[previous_slot].id > space_id) {
            next_slot = spaces_.atmosphere_head;
            while (next_slot != kNoSlot && spaces_.rows[next_slot].id < UINT32_MAX &&
                   spaces_.rows[next_slot].id < space_id) {
                next_slot = spaces_.rows[next_slot].atmosphere_next;
            }
            previous_slot = (next_slot == kNoSlot)
                ? spaces_.atmosphere_tail
                : spaces_.rows[next_slot].atmosphere_prev;
        } else {
            next_slot = (previous_slot == kNoSlot)
                ? spaces_.atmosphere_head
                : spaces_.rows[previous_slot].atmosphere_next;
        }
        if (next_slot == kNoSlot || spaces_.rows[next_slot].id >= UINT32_MAX)
            spaces_.numeric_atmosphere_tail = space_slot;
    }
    spaces_.rows[space_slot].atmosphere_prev = previous_slot;
    spaces_.rows[space_slot].atmosphere_next = next_slot;
    if (previous_slot == kNoSlot)
        spaces_.atmosphere_head = space_slot;
    else
        spaces_.rows[previous_slot].atmosphere_next = space_slot;
    if (next_slot == kNoSlot)
        spaces_.atmosphere_tail = space_slot;
    else
        spaces_.rows[next_slot].atmosphere_prev = space_slot;
}

void Runtime::unlink_atmosphere_order(Slot space_slot) {
    const Slot previous_slot = spaces_.rows[space_slot].atmosphere_prev;
    const Slot next_slot = spaces_.rows[space_slot].atmosphere_next;
    if (previous_slot == kNoSlot)
        spaces_.atmosphere_head = next_slot;
    else
        spaces_.rows[previous_slot].atmosphere_next = next_slot;
    if (next_slot == kNoSlot)
        spaces_.atmosphere_tail = previous_slot;
    else
        spaces_.rows[next_slot].atmosphere_prev = previous_slot;
    if (spaces_.numeric_atmosphere_tail == space_slot) {
        spaces_.numeric_atmosphere_tail = (previous_slot != kNoSlot && spaces_.rows[previous_slot].id < UINT32_MAX)
            ? previous_slot
            : kNoSlot;
    }
    spaces_.rows[space_slot].atmosphere_prev = kNoSlot;
    spaces_.rows[space_slot].atmosphere_next = kNoSlot;
}

void Runtime::link_transition_list(Slot space_slot) {
    spaces_.rows[space_slot].transition_prev = spaces_.transition_tail;
    spaces_.rows[space_slot].transition_next = kNoSlot;
    if (spaces_.transition_tail == kNoSlot)
        spaces_.transition_head = space_slot;
    else
        spaces_.rows[spaces_.transition_tail].transition_next = space_slot;
    spaces_.transition_tail = space_slot;
}

void Runtime::unlink_transition_list(Slot space_slot) {
    const Slot previous_slot = spaces_.rows[space_slot].transition_prev;
    const Slot next_slot = spaces_.rows[space_slot].transition_next;
    if (previous_slot == kNoSlot)
        spaces_.transition_head = next_slot;
    else
        spaces_.rows[previous_slot].transition_next = next_slot;
    if (next_slot == kNoSlot)
        spaces_.transition_tail = previous_slot;
    else
        spaces_.rows[next_slot].transition_prev = previous_slot;
    spaces_.rows[space_slot].transition_prev = kNoSlot;
    spaces_.rows[space_slot].transition_next = kNoSlot;
}

void Runtime::install_atmosphere(
    Slot space_slot,
    DefIdx target_index,
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
) {
    auto &space = spaces_.rows[space_slot];
    const serakki::space::runtime::AtmosphereOverride previous_override = space.atmosphere;
    serakki::space::runtime::AtmosphereOverride next_override{};
    next_override.present = true;
    next_override.target_idx = target_index;
    if (transition) {
        next_override.from_uid = transition->from_uid;
        next_override.duration_ms = transition->duration_ms;
        next_override.elapsed_ms = transition->elapsed_ms;
    }

    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
        journal_.atmospheres.push_back(previous_override);
        undo::Entry entry{};
        entry.op = undo::Operation::space_atmosphere;
        entry.slot = space_slot;
        entry.p.snap.idx = snapshot_index;
        journal_.entries.push_back(entry);
    }

    if (!previous_override.present) link_atmosphere_order(space_slot);
    if (previous_override.from_uid == 0 && next_override.from_uid != 0)
        link_transition_list(space_slot);
    else if (previous_override.from_uid != 0 && next_override.from_uid == 0)
        unlink_transition_list(space_slot);
    space.atmosphere = next_override;
    set_has_atmosphere_map(true);
}

void Runtime::select_atmosphere(Identity space_id, Uid target_uid, serakki::time::Milliseconds duration_ms) {
    auto transition_failure = [&](const char *reason) {
        return Failure(
            WireErrorCode::atmosphere_transition,
            {{FailureField::space, space_id},
             {FailureField::atmosphere_uid, target_uid},
             {FailureField::reason, reason}},
            "Atmosphere transition cannot resolve its context."
        );
    };
    const DefIdx target_index = config_.find_atmosphere(target_uid);
    if (target_index == kNoDef) throw transition_failure("missing-atmosphere");
    const Slot space_slot = spaces_.find(space_id);
    if (space_slot == kNoSlot) throw transition_failure("missing-space");
    const DefRef current_atmosphere = effective_atmosphere(space_slot);
    if (current_atmosphere.uid == 0) throw transition_failure("missing-atmosphere");
    if (current_atmosphere.uid == target_uid) return;
    if (duration_ms > Clock::kDayMs)
        throw Failure(WireErrorCode::invalid_runtime, "Atmosphere duration is invalid.");
    std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
    if (duration_ms != 0) {
        transition = serakki::atmosphere::state::AtmosphereTransitionState{
            current_atmosphere.uid, static_cast<std::uint32_t>(duration_ms), 0,
        };
    }
    install_atmosphere(space_slot, target_index, transition);
    dirty_ = true;
}

void Runtime::clear_atmosphere(Slot space_slot) {
    auto &space = spaces_.rows[space_slot];
    if (!space.atmosphere.present) return;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
        journal_.atmospheres.push_back(space.atmosphere);
        undo::Entry entry{};
        entry.op = undo::Operation::space_atmosphere;
        entry.slot = space_slot;
        entry.p.snap.idx = snapshot_index;
        journal_.entries.push_back(entry);
    }
    if (space.atmosphere.from_uid != 0) unlink_transition_list(space_slot);
    unlink_atmosphere_order(space_slot);
    space.atmosphere = {};
    dirty_ = true;
}

void Runtime::advance_atmospheres(Identity step_cutoff) {
    for (Slot space_slot = spaces_.transition_head; space_slot != kNoSlot;) {
        const Slot next_slot = spaces_.rows[space_slot].transition_next;
        if (spaces_.rows[space_slot].id <= step_cutoff) {
            const serakki::space::runtime::AtmosphereOverride previous_override =
                spaces_.rows[space_slot].atmosphere;
            const auto elapsed_ms = previous_override.elapsed_ms + Clock::kGameMsPerStep;
            if (journal_.transaction_depth > 0 && !journal_.applying) {
                const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal_.atmospheres.size());
                journal_.atmospheres.push_back(previous_override);
                undo::Entry entry{};
                entry.op = undo::Operation::space_atmosphere;
                entry.slot = space_slot;
                entry.p.snap.idx = snapshot_index;
                journal_.entries.push_back(entry);
            }
            if (elapsed_ms >= previous_override.duration_ms) {
                spaces_.rows[space_slot].atmosphere.from_uid = 0;
                spaces_.rows[space_slot].atmosphere.duration_ms = 0;
                spaces_.rows[space_slot].atmosphere.elapsed_ms = 0;
                unlink_transition_list(space_slot);
            } else {
                spaces_.rows[space_slot].atmosphere.elapsed_ms = elapsed_ms;
            }
            dirty_ = true;
        }
        space_slot = next_slot;
    }
}

}
