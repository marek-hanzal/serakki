#pragma once

#include "contact/schema/refusal.hpp"
#include "error/schema/failure_ref.hpp"
#include "session-state/schema/issue.hpp"

#include <cstdint>
#include <string>
#include <vector>

namespace serakki::error {

    enum class WireErrorCode : std::uint32_t;

    /*
     * An engine rejection carried to the command, query or host boundary. It owns
     * everything needed to encode the refusal or report a native diagnostic after
     * the operation's draft state has been rolled back.
     */
    struct Failure {
        using Payload =
            std::variant<std::monostate, std::vector<FailureRef>, contact::Refusal, std::vector<session::state::Issue>>;

        /* Stable reason used to classify the failure and write it over SKB3. */
        WireErrorCode code;

        /* Diagnostic data for the recipient, selected by the rejecting operation. */
        Payload payload;

        /* Native diagnostic text for tests and callers of the C++ interface. */
        std::string message;
    };

} // namespace serakki::error
