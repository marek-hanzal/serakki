#include "error/fn/make.hpp"

#include "contact/schema/refusal.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "session-state/schema/issue.hpp"

#include <initializer_list>
#include <string>
#include <utility>
#include <vector>

namespace serakki::error {

    Failure make(WireErrorCode code, std::string message) {
        return {code, {}, std::move(message)};
    }

    Failure make(WireErrorCode code, std::initializer_list<FailureRef> references, std::string message) {
        return {code, std::vector<FailureRef>(references), std::move(message)};
    }

    Failure make(WireErrorCode code, std::vector<FailureRef> references, std::string message) {
        return {code, std::move(references), std::move(message)};
    }

    Failure make(contact::Refusal detail, std::string message) {
        return {WireErrorCode::interaction_unavailable, detail, std::move(message)};
    }

    Failure make(std::vector<session::state::Issue> issues) {
        return {WireErrorCode::runtime_invalid, std::move(issues), "The Game runtime is invalid."};
    }

} // namespace serakki::error
