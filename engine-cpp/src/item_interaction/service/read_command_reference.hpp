#pragma once

#include "item_interaction/schema/item_reference.hpp"

namespace serakki {
[[nodiscard]] const RuntimeItem &read_command_reference(const RuntimeState &state,
                                                        const ItemCommandReference &reference);
} // namespace serakki
