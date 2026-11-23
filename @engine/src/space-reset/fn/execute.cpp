#include "space-reset/fn/execute.hpp"

#include "space/fn/find.hpp"
#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"

#include <string>

namespace serakki::space::reset {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;

void execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::identity::Identity space,
    serakki::uid::Uid definition_uid
) {
    const auto &config = runtime.config();
    const neon::DefIdx definition = serakki::space::find(config.spaces, definition_uid);
    if (definition == neon::kNoDef)
        throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, definition_uid}}, "Space def missing.");

    const serakki::slot::Slot space_slot = runtime.spaces().find(space);
    if (space_slot == neon::kNoSlot)
        throw Failure(WireErrorCode::space_not_found, {{FailureField::space, space}}, "Space missing.");

    runtime.reset_space(space_slot, definition, records, config.start.current_space.uid);
}

}
