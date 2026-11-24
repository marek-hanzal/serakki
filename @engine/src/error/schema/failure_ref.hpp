#pragma once

#include "error/schema/single_job_ref.hpp" // IWYU pragma: export

#include <cstdint>
#include <string>
#include <variant> // IWYU pragma: export

namespace serakki::error {

    enum class FailureField : std::uint8_t;

    /* Carries an operand or reason that lets the recipient interpret a failure. */
    struct FailureRef {
        /* Describes the meaning and SKB3 encoding of the value. */
        FailureField field;

        /* An unsigned value, a diagnostic reason, or a blocking Job identity. */
        std::variant<std::uint64_t, std::string, SingleJobRef> value;
    };

} // namespace serakki::error
