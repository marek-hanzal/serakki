#include "atmosphere/fn/override.hpp"

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/fn/effective.hpp"
#include "atmosphere/fn/link.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "clock/constant/game_ms_per_step.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::atmosphere {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void set_map(serakki::session::Session &session, bool present) {
        if (session.header.has_atmosphere_map == present) {
            return;
        }
        serakki::undo::log(session.journal, session.header);
        session.header.has_atmosphere_map = present;
    }

    void install(
        serakki::session::Session &session,
        Slot space_slot,
        definition::Index target_index,
        std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
    ) {
        auto &space = session.spaces.rows[space_slot];
        const serakki::space::runtime::AtmosphereOverride previous_override = space.atmosphere;
        serakki::space::runtime::AtmosphereOverride next_override{};
        next_override.present = true;
        next_override.target_idx = target_index;
        if (transition) {
            next_override.from_uid = transition->from_uid;
            next_override.duration_ms = transition->duration_ms;
            next_override.elapsed_ms = transition->elapsed_ms;
        }

        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.atmospheres.size());
            session.journal.atmospheres.push_back(previous_override);
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::space_atmosphere,
                    .slot = space_slot,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }

        if (!previous_override.present) {
            serakki::atmosphere::link_override(session.spaces, space_slot);
        }
        if (previous_override.from_uid == 0 && next_override.from_uid != 0) {
            serakki::atmosphere::link_transition(session.spaces, space_slot);
        } else if (previous_override.from_uid != 0 && next_override.from_uid == 0) {
            serakki::atmosphere::unlink_transition(session.spaces, space_slot);
        }
        space.atmosphere = next_override;
        serakki::atmosphere::set_map(session, true);
    }

    void select(
        serakki::session::Session &session,
        Slot space_slot,
        definition::Index target_idx,
        std::uint32_t duration_ms
    ) {
        const auto &space = session.spaces.rows[space_slot];
        const definition::Reference current_atmosphere = serakki::atmosphere::effective(space, *session.config);
        if (current_atmosphere.uid == 0) {
            throw error::make(
                WireErrorCode::atmosphere_transition,
                {{FailureField::space, space.id},
                 {FailureField::atmosphere_uid, session.config->atmospheres.entries[target_idx].uid},
                 {FailureField::reason, "missing-atmosphere"}},
                "Atmosphere transition cannot resolve its context."
            );
        }
        if (current_atmosphere.index == target_idx) {
            return;
        }
        std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition;
        if (duration_ms != 0) {
            transition = serakki::atmosphere::state::AtmosphereTransitionState{
                current_atmosphere.uid,
                duration_ms,
                0,
            };
        }
        serakki::atmosphere::install(session, space_slot, target_idx, transition);
        session.dirty = true;
    }

    void clear(serakki::session::Session &session, Slot space_slot) {
        auto &space = session.spaces.rows[space_slot];
        if (!space.atmosphere.present) {
            return;
        }
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.atmospheres.size());
            session.journal.atmospheres.push_back(space.atmosphere);
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::space_atmosphere,
                    .slot = space_slot,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }
        if (space.atmosphere.from_uid != 0) {
            serakki::atmosphere::unlink_transition(session.spaces, space_slot);
        }
        serakki::atmosphere::unlink_override(session.spaces, space_slot);
        space.atmosphere = {};
        session.dirty = true;
    }

    void advance(serakki::session::Session &session, Identity step_cutoff) {
        for (Slot space_slot = session.spaces.transition_head; space_slot != kNoSlot;) {
            const Slot next_slot = session.spaces.rows[space_slot].transition_next;
            if (session.spaces.rows[space_slot].id <= step_cutoff) {
                const serakki::space::runtime::AtmosphereOverride previous_override =
                    session.spaces.rows[space_slot].atmosphere;
                const auto elapsed_ms = previous_override.elapsed_ms + serakki::clock::kGameMsPerStep;
                if (session.journal.transaction_depth > 0 && !session.journal.applying) {
                    const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.atmospheres.size());
                    session.journal.atmospheres.push_back(previous_override);
                    session.journal.entries.push_back(
                        {
                            .operation = undo::Operation::space_atmosphere,
                            .slot = space_slot,
                            .payload = {.snapshot_index = snapshot_index},
                        }
                    );
                }
                if (elapsed_ms >= previous_override.duration_ms) {
                    session.spaces.rows[space_slot].atmosphere.from_uid = 0;
                    session.spaces.rows[space_slot].atmosphere.duration_ms = 0;
                    session.spaces.rows[space_slot].atmosphere.elapsed_ms = 0;
                    serakki::atmosphere::unlink_transition(session.spaces, space_slot);
                } else {
                    session.spaces.rows[space_slot].atmosphere.elapsed_ms = elapsed_ms;
                }
                session.dirty = true;
            }
            space_slot = next_slot;
        }
    }

} // namespace serakki::atmosphere
