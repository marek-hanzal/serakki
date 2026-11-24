#pragma once

#include <memory>
#include <string_view>

namespace serakki::config {
    struct Config;
}

namespace serakki::random {
    struct State;
}

namespace serakki::session {

    struct Session;

    /*
     * Opens a Session from a host's SKB3 Construct. A fresh Session starts with
     * the supplied seed. A restored Session resumes the saved gameplay state,
     * random stream, identity cursor and publication sequence.
     */
    [[nodiscard]] std::unique_ptr<Session> create(std::string_view bytes);

    /* Opens empty live stores with compiled definitions and an admitted random stream. */
    [[nodiscard]] std::unique_ptr<Session> create(std::unique_ptr<const config::Config> config, random::State random);

} // namespace serakki::session
