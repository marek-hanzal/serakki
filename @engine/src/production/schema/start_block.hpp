#pragma once

#include <cstdint>

namespace serakki::production {

    /* Reasons for refusing to start a valid Recipe on a live Item. */
    enum class StartBlock : std::uint8_t { held, busy, available, run_while, shortage };

} // namespace serakki::production
