#include "production/fn/gate.hpp"

#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::production {

    serakki::condition::Result gate(
        serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        definition::Index condition_index,
        serakki::condition::Scratch &scratch,
        bool explain
    ) {
        if (condition_index == definition::kNoIndex) {
            return {true, 0, {}, false};
        }
        return serakki::condition::evaluate(
            condition_index,
            serakki::condition::live(session, owner_slot),
            scratch,
            explain
        );
    }

} // namespace serakki::production
