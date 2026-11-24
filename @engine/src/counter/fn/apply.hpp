#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "counter/fn/edit.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "slot/schema/slot.hpp"

#include <optional>
#include <utility>

namespace serakki {
    namespace session {
        struct Session;
    } // namespace session
} // namespace serakki

namespace serakki::counter {

    /*
     * Applies a Counter delta to an admitted live owner slot. The caller
     * verifies Self and its hold before writing. Session applies the current
     * bounds and journals the change. The Record carries the selected
     * identities and both states when the value changes.
     * Hot Outcome paths call this per Counter, so the definition is visible
     * at the call sites for inlining.
     */
    inline void apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        const serakki::outcome::plan::Counter &effect
    ) {
        const auto change = serakki::counter::change(session, owner_slot, effect.counter.index, effect.delta);
        if (!change || change->first == change->second) {
            return;
        }

        const auto &[previous, current] = *change;
        serakki::record::append(
            records,
            serakki::counter::record::CounterChangeRecord{
                effect.owner_id,
                effect.owner_uid,
                effect.counter.uid,
                previous,
                current,
            }
        );
    }

} // namespace serakki::counter
