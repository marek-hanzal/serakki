#pragma once

#include "item_interaction/schema/item_hold.hpp"
#include "item_interaction/schema/item_reference.hpp"

namespace serakki {
class RuntimeDraft;
class RuntimeIdAllocator;
[[nodiscard]] HoldResult hold_item(RuntimeDraft &draft, const BoardItemReference &reference,
                                   RuntimeIdAllocator &identity);
[[nodiscard]] nlohmann::ordered_json write_hold_result(const HoldResult &result);
} // namespace serakki
