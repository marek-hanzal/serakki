#pragma once

#include <cstdint>

namespace serakki::uid {

    /**
     * Number assigned to a definition in authored content, such as an Item,
     * Space or Rule. Every Item spawned from the same definition refers to the
     * same UID. Checkpoints keep this reference so restore can resolve the
     * definition against the loaded Config.
     *
     * Authored UIDs are positive. Fields that allow an absent reference use zero.
     */
    using Uid = std::uint32_t;

} // namespace serakki::uid
