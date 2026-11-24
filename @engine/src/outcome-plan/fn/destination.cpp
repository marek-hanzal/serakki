#include "outcome-plan/fn/destination.hpp"

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome/schema/destination.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "space-destination/schema/kind.hpp"
#include "undo/schema/pin.hpp"

#include <string>

namespace serakki::outcome::plan {

    Destination destination(
        const outcome::Destination &spec,
        const Context &context,
        serakki::identity::Identity self_id
    ) {
        Destination resolved{};
        resolved.kind = spec.kind;
        switch (spec.kind) {
        case serakki::space::destination::Kind::previous: {
            auto &session = context.condition.session;
            serakki::undo::Pin population_pin(session, context.condition.population_mark);
            resolved.captured_space = session.header.previous_space;
            break;
        }
        case serakki::space::destination::Kind::parent:
            resolved.captured_space = require_origin(context.condition.origin).space;
            break;
        case serakki::space::destination::Kind::global:
            resolved.space = spec.space;
            break;
        case serakki::space::destination::Kind::inventory:
            resolved.owner_is_self = spec.owner == outcome::Destination::Owner::self;
            if (resolved.owner_is_self) {
                require_self(self_id);
                resolved.owner_id = self_id;
            } else {
                if (context.interaction_target == 0) {
                    throw error::make(
                        serakki::error::WireErrorCode::outcome_context,
                        {{serakki::error::FailureField::reason, "missing-interaction-target"}},
                        "Interaction target context is missing."
                    );
                }
                resolved.owner_id = context.interaction_target;
            }
            resolved.space = spec.space;
            break;
        }
        return resolved;
    }

} // namespace serakki::outcome::plan
