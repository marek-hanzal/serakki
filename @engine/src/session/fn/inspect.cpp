#include "session/fn/inspect.hpp"

#include "error/failure.hpp"
#include "session-index/fn/validate.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/fn/validate.hpp"
#include "session-state/schema/state.hpp"
#include "session/schema/session.hpp"
#include "skb3-inspection/fn/write.hpp"

#include <optional>
#include <memory>

namespace serakki::session {

void inspect(const Session &session, skb3::Writer &writer) {
    std::optional<neon::Failure> failure;
    try {
        session::state::validate(session::state::capture(session), *session.config);
        session::index::validate(session);
    } catch (const neon::Failure &error) {
        failure = error;
    }
    skb3::inspection::write(writer, failure ? &*failure : nullptr);
}

}
