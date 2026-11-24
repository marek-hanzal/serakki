#pragma once

#include "command-result/schema/result.hpp"

#include <cstdint>
#include <span>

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
     * Borrows the settled command for one synchronous write. A failure takes
     * the result branch after the selected Records have been emitted.
     * Session and Records provide the live and captured Items referenced
     * by the successful result.
     */
    struct Reply {
        std::uint64_t operation;
        std::uint64_t sequence;
        const serakki::session::Session &session;
        const serakki::record::Records &records;
        std::span<const std::uint32_t> published;
        const serakki::command::result::CommandResult &result;
        const serakki::error::Failure *failure;
    };

} // namespace serakki::skb3::command
