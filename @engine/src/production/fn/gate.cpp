#include "production/fn/gate.hpp"

#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::production {

serakki::condition::Result gate(
    serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    neon::DefIdx condition_index,
    serakki::condition::Scratch &scratch,
    bool explain
) {
    if (condition_index == neon::kNoDef) return {true, 0, {}, false};
    return serakki::condition::evaluate(condition_index, serakki::condition::live(runtime, owner_slot), scratch, explain);
}

}
