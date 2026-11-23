#pragma once

#include "random/schema/state.hpp"

#include <cstdint>

namespace serakki::condition {
struct Scratch;
}

namespace serakki::interaction::view {
struct View;
}

namespace serakki::presentation {
struct State;
}

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::session {
struct Session;
}

namespace serakki::skb3::query {

/*
 * The settled Session state and reusable buffers borrowed for one query.
 * Session permits temporary rewind for projections of pinned Conditions.
 */
struct Context {
    serakki::session::Session &session;

    /* Observation, pending facts and Detail watch used by host projections. */
    const serakki::presentation::State &presentation;

    /* Active gesture shown in publication, if one is present. */
    const serakki::interaction::view::View *interaction;

    /* Workspaces reused when projecting gates and Recipe readiness. */
    serakki::condition::Scratch &conditions;
    serakki::production::input::Scratch &inputs;

    /* Commit observed by the query and generator state captured by save. */
    std::uint64_t sequence;
    const serakki::random::State::Words &random_words;

    /* Host setting for gesture assistance during publication. */
    bool simple_mode;
};

}
