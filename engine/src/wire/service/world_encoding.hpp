#pragma once

#include "wire/service/binary_reply.hpp"

namespace serakki {
    void append_world_state(
        BinaryReplyWriter &output,
        const WorldRead &read,
        CheckpointMode mode = CheckpointMode::exact
    );
} // namespace serakki
