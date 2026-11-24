#include "session/fn/control.hpp"

#include "interaction/schema/state.hpp"
#include "session/schema/session.hpp"
#include "skb3-control/fn/handle.hpp"

namespace serakki::session {

    void control(Session &session, std::string_view bytes, skb3::Writer &writer) {
        skb3::control::handle(
            bytes,
            writer,
            session.presentation,
            session.interaction.active,
            session.sequence,
            session.identity_cursor
        );
    }

} // namespace serakki::session
