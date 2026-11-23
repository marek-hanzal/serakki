#include "session/fn/inspect.hpp"

#include "error/failure.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "session/schema/session.hpp"
#include "skb3-inspection/fn/write.hpp"

#include <optional>

namespace serakki::session {

void inspect(const Session &session, skb3::Writer &writer) {
    std::optional<neon::Failure> failure;
    try {
        runtime::state::validate(runtime::state::capture(session.runtime), session.runtime.config());
        runtime::index::validate(session.runtime);
    } catch (const neon::Failure &error) {
        failure = error;
    }
    skb3::inspection::write(writer, failure ? &*failure : nullptr);
}

}
