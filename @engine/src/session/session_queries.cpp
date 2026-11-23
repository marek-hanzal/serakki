#include "session/session.hpp"

#include "error/failure.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "random/service/random_service.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-control/fn/handle.hpp"
#include "skb3-inspection/fn/write.hpp"
#include "skb3-query/fn/handle.hpp"
#include "skb3-query/schema/context.hpp"

#include <optional>
#include <string_view>

namespace serakki::skb3 {
struct Writer;
}

namespace neon {

using serakki::skb3::Writer;

void Session::handle_query(std::string_view bytes, Writer &writer) {
    const auto &active = interaction_.active;
    serakki::skb3::query::handle(
        bytes,
        writer,
        {
            .runtime = runtime_,
            .presentation = presentation_,
            .interaction = active ? &*active : nullptr,
            .conditions = condition_scratch_,
            .inputs = input_scratch_,
            .sequence = seq_,
            .random_words = rng_.words(),
            .simple_mode = simple_mode_,
        }
    );
}

void Session::handle_control(std::string_view bytes, Writer &writer) {
    serakki::skb3::control::handle(bytes, writer, presentation_, interaction_.active, seq_, runtime_.identity_cursor());
}

void Session::inspect(Writer &writer) const {
    std::optional<Failure> failure;
    try {
        serakki::runtime::state::validate(serakki::runtime::state::capture(runtime_), runtime_.config());
        serakki::runtime::index::validate(runtime_);
    } catch (const Failure &error) {
        failure = error;
    }
    serakki::skb3::inspection::write(writer, failure ? &*failure : nullptr);
}

} // namespace neon
