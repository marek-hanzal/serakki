#include "game_error/error/failure.hpp"

namespace serakki {
    std::optional<Identity> Failure::item_id() const noexcept {
        if (const auto *fields = std::get_if<std::vector<FailureReference>>(&data_))
            for (const auto &field : *fields)
                if (field.field == FailureField::item_id)
                    if (const auto *id = std::get_if<std::uint64_t>(&field.value))
                        return *id;
        return {};
    }
} // namespace serakki
