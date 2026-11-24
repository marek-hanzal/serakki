#pragma once

#include "error/schema/failure.hpp"
#include "error/schema/failure_ref.hpp"
#include "session-state/schema/issue.hpp"

#include <cstdint>
#include <initializer_list> // IWYU pragma: keep
#include <string>
#include <vector>

namespace serakki::contact {
    struct Refusal;
}

namespace serakki::error {

    enum class WireErrorCode : std::uint32_t;

    /* Builds a rejection carried by its code alone on the wire. */
    [[nodiscard]] Failure make(WireErrorCode code, std::string message);

    /* Captures a fixed set of diagnostic values in caller order. */
    [[nodiscard]] Failure make(WireErrorCode code, std::initializer_list<FailureRef> references, std::string message);

    /* Takes the diagnostic values assembled by a rejecting operation. */
    [[nodiscard]] Failure make(WireErrorCode code, std::vector<FailureRef> references, std::string message);

    /* Encodes a refused contact with its rule and blocking witness. */
    [[nodiscard]] Failure make(contact::Refusal detail, std::string message);

    /* Reports violations found while validating the runtime snapshot. */
    [[nodiscard]] Failure make(std::vector<session::state::Issue> issues);

} // namespace serakki::error
