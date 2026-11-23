#include "outcome-plan/fn/destination.hpp"

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "outcome/schema/destination.hpp"
#include "space-destination/schema/kind.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "runtime-undo/service/rewind_guard.hpp"
#include "runtime/service/runtime.hpp"
#include "definition/schema/def_ref.hpp"

#include <string>

namespace serakki::outcome::plan {

Destination destination(const outcome::Destination &spec, const Context &context, serakki::identity::Identity self_id) {
    Destination resolved{};
    resolved.kind = spec.kind;
    switch (spec.kind) {
    case serakki::space::destination::Kind::previous: {
        auto &runtime = context.condition.runtime;
        serakki::runtime::undo::RewindGuard rewind(runtime, context.condition.population_mark);
        resolved.captured_space = runtime.previous_space();
        break;
    }
    case serakki::space::destination::Kind::parent:
        resolved.captured_space = require_origin(context.condition.origin).space;
        break;
    case serakki::space::destination::Kind::global:
        resolved.space = require(spec.space);
        break;
    case serakki::space::destination::Kind::inventory:
        resolved.owner_is_self = spec.owner == outcome::Destination::Owner::self;
        if (resolved.owner_is_self) {
            require_self(self_id);
            resolved.owner_id = self_id;
        } else {
            if (context.interaction_target == 0) {
                throw neon::Failure(
                    neon::WireErrorCode::outcome_context,
                    {{neon::FailureField::reason, "missing-interaction-target"}},
                    "Interaction target context is missing."
                );
            }
            resolved.owner_id = context.interaction_target;
        }
        resolved.space = require(spec.space);
        break;
    }
    return resolved;
}

}
