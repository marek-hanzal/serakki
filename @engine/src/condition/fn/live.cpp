#include "condition/fn/live.hpp"

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <optional>
#include <vector>

namespace serakki::condition {

Context live(serakki::runtime::Runtime &runtime, serakki::slot::Slot owner_slot) {
    const auto &items = runtime.items();
    const auto definition_index = items.definitions[owner_slot];
    const auto mark = runtime.undo_mark();
    return {
        runtime,
        mark,
        mark,
        mark,
        owner_slot,
        items.ids[owner_slot],
        items.locations[owner_slot],
        {runtime.config().items.entries[definition_index].uid, definition_index},
    };
}

}
