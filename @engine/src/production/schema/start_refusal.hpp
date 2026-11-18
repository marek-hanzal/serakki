#pragma once

#include "catalog/schema/definition_id.hpp"
#include "session/schema/identity.hpp"

#include <cstddef>
#include <cstdint>

namespace serakki {
    enum class StartBlock : std::uint8_t { held, busy, available, run_while, shortage };

    // Owned scalars survive reuse of allocation scratch and later World mutation.
    struct StartRefusal {
        StartBlock block = StartBlock::shortage;
        Identity owner = 0;
        DefinitionId recipe = 0;
        Identity job = 0;
        std::size_t input_index = 0;
    };
} // namespace serakki
