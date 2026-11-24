#pragma once

#include "command-result/schema/result.hpp"

#include <cstdint>

namespace serakki::error {
    struct Failure;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::skb3::command {

    /*
     * Borrows the settled command for one synchronous write. Session and
     * Records provide the live and captured Items referenced by the
     * successful result.
     */
    struct Reply {
        std::uint64_t operation;
        std::uint64_t sequence;
        const serakki::session::Session &session;
        const serakki::record::Records &records;
        const serakki::command::result::CommandResult &result;
        const serakki::error::Failure *failure;
    };

} // namespace serakki::skb3::command
