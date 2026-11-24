#include "error/fn/item_id.hpp"

#include "error/schema/failure.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "identity/schema/identity.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::error {

    std::optional<identity::Identity> item_id(const Failure &failure) noexcept {
        const auto *references = std::get_if<std::vector<FailureRef>>(&failure.payload);
        if (references) {
            for (const auto &reference : *references) {
                if (reference.field == FailureField::item_id) {
                    if (const auto *value = std::get_if<std::uint64_t>(&reference.value)) {
                        return *value;
                    }
                }
            }
        }
        return {};
    }

} // namespace serakki::error
