#pragma once

#include "movement/schema/interaction.hpp"

namespace serakki {
    class WireValue;
    [[nodiscard]] SemanticDropCommand read_semantic_drop_command(WireValue actor, WireValue target);
    [[nodiscard]] DropCommand read_drop_command(WireValue source);
    [[nodiscard]] ReceiveCommand read_receive_command(WireValue source);
} // namespace serakki
