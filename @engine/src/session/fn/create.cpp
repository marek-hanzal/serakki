#include "session/fn/create.hpp"

#include "checkpoint/schema/checkpoint.hpp"
#include "condition/fn/prepare.hpp"
#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "clock/schema/clock.hpp"
#include "playlist/schema/catalog.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/state.hpp"
#include "random/schema/state.hpp"
#include "runtime/fn/restore.hpp"
#include "runtime/service/runtime.hpp"
#include "session/schema/session.hpp"
#include "skb3-construct/fn/read.hpp"
#include "skb3-construct/schema/request.hpp"
#include "start/schema/definition.hpp"

#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::session {

std::unique_ptr<Session> create(std::string_view bytes) try {
    auto request = skb3::construct::read(bytes);
    const auto *checkpoint = std::get_if<checkpoint::Checkpoint>(&request.initial);
    const auto &config = *request.config;
    const auto words = checkpoint ? checkpoint->random_words : std::get<random::State::Words>(request.initial);

    /* Construct in place so the Outcome workspace can borrow sibling fields. */
    auto session = std::unique_ptr<Session>(new Session{
        .config = std::move(request.config),
        .runtime = runtime::Runtime{config},
        .condition_scratch = condition::prepare(config),
        .random = {.words = words},
        .sequence = checkpoint ? checkpoint->sequence : 0,
        .simple_mode = request.simple_mode,
    });
    session->presentation.facts.reserve(presentation::fact::kLimit);
    session->runtime.set_identity_cursor(checkpoint ? checkpoint->identity_cursor : 0);
    session->runtime.set_time(config.start.time);
    session->runtime.set_playlist(config.playlists.default_uid);
    session->runtime.clear_dirty();
    if (checkpoint) runtime::restore(session->runtime, checkpoint->state);
    return session;
} catch (const std::invalid_argument &) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, "Invalid Engine input.");
}

}
