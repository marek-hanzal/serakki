#include "space-reset/fn/replace.hpp"
#include "space-reset/fn/execute.hpp"
#include "space/fn/find.hpp"
#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"
#include "start/schema/definition.hpp"

#include <string>
#include <memory>

namespace serakki::space::reset {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;

void execute(
    serakki::session::Session &session,
    serakki::record::Records &records,
    serakki::identity::Identity space,
    serakki::uid::Uid definition_uid
) {
    const auto &config = *session.config;
    const neon::DefIdx definition = serakki::space::find(config.spaces, definition_uid);
    if (definition == neon::kNoDef)
        throw Failure(WireErrorCode::space_not_found, {{FailureField::space_uid, definition_uid}}, "Space def missing.");

    const serakki::slot::Slot space_slot = serakki::space::find(session.spaces, space);
    if (space_slot == neon::kNoSlot)
        throw Failure(WireErrorCode::space_not_found, {{FailureField::space, space}}, "Space missing.");

    serakki::space::reset::replace(session, space_slot, definition, records, config.start.current_space.uid);
}

}
