#include "session/fn/query.hpp"

#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "random/schema/state.hpp"
#include "session/schema/session.hpp"
#include "skb3-query/fn/handle.hpp"
#include "skb3-query/schema/context.hpp"

#include <optional>

namespace serakki::session {

void query(Session &session, std::string_view bytes, skb3::Writer &writer) {
    const auto &active = session.interaction.active;
    skb3::query::handle(
        bytes,
        writer,
        {
            .runtime = session.runtime,
            .presentation = session.presentation,
            .interaction = active ? &*active : nullptr,
            .conditions = session.condition_scratch,
            .inputs = session.input_scratch,
            .sequence = session.sequence,
            .random_words = session.random.words,
            .simple_mode = session.simple_mode,
        }
    );
}

}
