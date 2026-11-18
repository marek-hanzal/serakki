#pragma once

#include "catalog/schema/definition_id.hpp"

#include <cstdint>
#include <expected>
#include <stdexcept>

namespace serakki {
    enum class FaultReason : std::uint8_t {
        invalid_data,
        empty_group,
        missing_item,
        missing_group,
        missing_space,
        missing_atmosphere,
        missing_phase
    };

    // Immutable fault data. Lowering records a failure; the operation owning its
    // admission stage raises it with that invocation's Self/origin/provenance.
    struct ProgramFault {
        const char *message = "Invalid functional Config operand.";
        FaultReason reason = FaultReason::invalid_data;
        DefinitionId reference = 0;
        DefinitionId secondary = 0;
    };

    template <typename T> using Prepared = std::expected<T, ProgramFault>;

    class CatalogAdmissionError final : public std::invalid_argument {
      public:
        CatalogAdmissionError(const char *message, bool message_error = false)
            : std::invalid_argument(message), invalid_message(message_error) {
        }

        bool invalid_message;
    };
} // namespace serakki
