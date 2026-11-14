#pragma once

#include "item_interaction/schema/item_hold.hpp"

namespace serakki {
class RuntimeDraft;
[[nodiscard]] ReleaseResult release_item(RuntimeDraft &draft, const ItemHold &hold);
} // namespace serakki
