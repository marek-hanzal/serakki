#include "session/fn/create.hpp"

#include "checkpoint/schema/checkpoint.hpp"
#include "condition/fn/prepare.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/clock.hpp"
#include "outcome/schema/scratch.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/state.hpp"
#include "random/service/random_service.hpp"
#include "runtime/fn/restore.hpp"
#include "runtime/service/runtime.hpp"
#include "session/session.hpp"
#include "skb3-construct/fn/read.hpp"
#include "skb3-construct/schema/request.hpp"

#include <cstdint>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace neon {

Session::Session(
    std::unique_ptr<Config> config,
    serakki::random::RandomService::Words random_words,
    serakki::identity::Identity identity_cursor,
    std::uint64_t sequence,
    bool simple_mode
)
    : cfg_(std::move(config)),
      runtime_(*cfg_),
      condition_scratch_(serakki::condition::prepare(*cfg_)),
      outcome_scratch_{condition_scratch_, plan_scratch_, placement_scratch_},
      rng_(random_words),
      seq_(sequence),
      simple_mode_(simple_mode),
      cand_simple_mode_(simple_mode) {
    presentation_.facts.reserve(serakki::presentation::fact::kLimit);
    runtime_.set_identity_cursor(identity_cursor);
    runtime_.set_time(cfg_->start().time);
    runtime_.set_playlist(cfg_->default_playlist_uid());
    runtime_.clear_dirty();
}

}

namespace serakki::session {

std::unique_ptr<neon::Session> create(std::string_view bytes) try {
    auto request = serakki::skb3::construct::read(bytes);
    if (const auto *seed = std::get_if<serakki::random::RandomService::Words>(&request.initial)) {
        return std::unique_ptr<neon::Session>(
            new neon::Session(std::move(request.config), *seed, 0, 0, request.simple_mode)
        );
    }
    const auto &checkpoint = std::get<serakki::checkpoint::Checkpoint>(request.initial);
    auto session = std::unique_ptr<neon::Session>(new neon::Session(
        std::move(request.config), checkpoint.random_words, checkpoint.identity_cursor, checkpoint.sequence,
        request.simple_mode
    ));
    serakki::runtime::restore(session->runtime_, checkpoint.state);
    return session;
} catch (const std::invalid_argument &) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, "Invalid Engine input.");
}

}
