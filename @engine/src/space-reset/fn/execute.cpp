#include "space-reset/fn/execute.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-reset/fn/replace.hpp"
#include "space/fn/find.hpp"
#include "start/schema/definition.hpp"

#include <memory>
#include <string>

namespace serakki::space::reset {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;

    void execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity space,
        serakki::uid::Uid definition_uid
    ) {
        const auto &config = *session.config;
        const definition::Index definition = serakki::space::find(config.spaces, definition_uid);
        if (definition == definition::kNoIndex) {
            throw error::make(
                WireErrorCode::space_not_found,
                {{FailureField::space_uid, definition_uid}},
                "Space def missing."
            );
        }

        const serakki::slot::Slot space_slot = serakki::space::find(session.spaces, space);
        if (space_slot == slot::kNoSlot) {
            throw error::make(WireErrorCode::space_not_found, {{FailureField::space, space}}, "Space missing.");
        }

        serakki::space::reset::replace(session, space_slot, definition, records, config.start.current_space.uid);
    }

} // namespace serakki::space::reset
