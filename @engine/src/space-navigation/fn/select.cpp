#include "space-navigation/fn/select.hpp"
#include "space-navigation/fn/history.hpp"

#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"

#include <string>

namespace serakki::space::navigation {

    void select(serakki::session::Session &session, serakki::identity::Identity space) {
        if (serakki::space::find(session.spaces, space) == slot::kNoSlot) {
            throw error::make(
                serakki::error::WireErrorCode::space_not_found,
                {{serakki::error::FailureField::space, space}},
                "Space not initialized."
            );
        }
        serakki::space::navigation::set_current(session, space);
    }

} // namespace serakki::space::navigation
