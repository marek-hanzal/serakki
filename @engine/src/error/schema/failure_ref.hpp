#pragma once

#include "error/schema/single_job_ref.hpp"

#include <cstdint>
#include <string>
#include <utility>
#include <variant>

namespace serakki::error {

enum class FailureField : std::uint8_t;

/* Carries an operand or reason that lets the recipient interpret a failure. */
struct FailureRef {
    /* Describes the meaning and SKB3 encoding of the value. */
    FailureField field;

    /* An unsigned value, a diagnostic reason, or a blocking Job identity. */
    std::variant<std::uint64_t, std::string, SingleJobRef> value;

    FailureRef(FailureField field_id, std::uint64_t number) : field(field_id), value(number) {}
    FailureRef(FailureField field_id, const char *text) : field(field_id), value(std::string(text)) {}
    FailureRef(FailureField field_id, std::string text) : field(field_id), value(std::move(text)) {}
    FailureRef(FailureField field_id, SingleJobRef job) : field(field_id), value(job) {}
};

}
