#pragma once

#include "config/schema/core_config.hpp"
#include "world/service/world_read.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::inline next {
    // One input's claim on a stock Item.
    struct MaterialClaim {
        std::uint32_t input = 0, item = no_row;
    };

    // A Line's material allocation: the claims in input order, then stock rank,
    // the count each input could take, and the first authored input left short.
    struct MaterialMatch {
        std::vector<MaterialClaim> claims;
        std::vector<std::uint64_t> assigned;
        std::optional<std::uint32_t> shortage;
    };

    // Allocates a Line's inputs from the owner's Board: every other unheld Item,
    // ranked by Chebyshev distance, row, column and identity. Inputs with fewer
    // candidates choose first and re-route earlier choices along augmenting
    // paths, so the allocation is maximal; which input stays short and which
    // Items pay follow this exact order.
    [[nodiscard]] MaterialMatch match_materials(const WorldRead &read, std::uint32_t owner,
                                                const std::vector<config::Material> &inputs);
} // namespace serakki::inline next
