#pragma once

#include <cstdint>

namespace serakki::undo {

    /* A pinned read rewinds and replays. Rollback discards the mutations. */
    enum class Mode : std::uint8_t { rewind, replay, rollback };

} // namespace serakki::undo
