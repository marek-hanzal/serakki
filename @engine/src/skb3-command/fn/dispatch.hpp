#pragma once

#include "command-result/schema/result.hpp"

#include <cstdint>

namespace serakki::session {
    struct Draft;
    struct Session;
} // namespace serakki::session

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::skb3::command {

    enum class Operation : std::uint32_t;

    /*
     * Decodes a known command's payload and invokes its gameplay or host
     * operation. The Session caller owns the savepoint and settles the Draft
     * once dispatch has succeeded.
     */
    [[nodiscard]] serakki::command::result::CommandResult dispatch(
        session::Session &session,
        Operation operation,
        Reader &input,
        session::Draft &draft
    );

} // namespace serakki::skb3::command
