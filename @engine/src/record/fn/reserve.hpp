#pragma once

#include "record/schema/records.hpp"

#include <cstdint>
#include <variant>
#include <vector>

namespace serakki::record {

    /*
     * Reserves the command position of a fact that depends on nested effects.
     * The caller fills this position on acceptance or truncates it on rollback.
     */
    [[nodiscard]] inline std::uint32_t reserve(Records &records) {
        const auto index = static_cast<std::uint32_t>(records.entries.size());
        records.entries.emplace_back(std::monostate{});
        return index;
    }

} // namespace serakki::record
