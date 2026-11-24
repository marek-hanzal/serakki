#include "session/fn/inspect.hpp"

#include "error/schema/failure.hpp"
#include "session-index/fn/validate.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/fn/validate.hpp"
#include "session-state/schema/state.hpp"
#include "session/schema/session.hpp"
#include "skb3-inspection/fn/write.hpp"

#include <memory>
#include <optional>

namespace serakki::session {

    void inspect(const Session &session, skb3::Writer &writer) {
        std::optional<serakki::error::Failure> failure;
        try {
            session::state::validate(session::state::capture(session), *session.config);
            session::index::validate(session);
        } catch (const serakki::error::Failure &error) {
            failure = error;
        }
        skb3::inspection::write(writer, failure ? &*failure : nullptr);
    }

} // namespace serakki::session
