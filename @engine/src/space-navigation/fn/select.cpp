#include "space-navigation/fn/history.hpp"
#include "space-navigation/fn/select.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "space/fn/find.hpp"
#include "session/schema/session.hpp"

#include <string>

namespace serakki::space::navigation {

void select(serakki::session::Session &session, serakki::identity::Identity space) {
    if (serakki::space::find(session.spaces, space) == neon::kNoSlot) {
        throw neon::Failure(
            neon::WireErrorCode::space_not_found, {{neon::FailureField::space, space}}, "Space not initialized."
        );
    }
    serakki::space::navigation::set_current(session, space);
}

}
