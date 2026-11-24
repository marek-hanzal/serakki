#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>
#include <optional>
#include <string_view>

namespace serakki::interaction::view {
    struct View;
}

namespace serakki::presentation {
    struct State;
}

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::skb3::control {

    /*
     * Validates one host control before updating presentation or the active
     * gesture. The reply carries the Session's settled sequence and identity
     * cursor so the host can match the acknowledgment to its observation.
     */
    void handle(
        std::string_view bytes,
        Writer &output,
        serakki::presentation::State &presentation,
        std::optional<serakki::interaction::view::View> &active,
        std::uint64_t sequence,
        serakki::identity::Identity identity_cursor
    );

} // namespace serakki::skb3::control
