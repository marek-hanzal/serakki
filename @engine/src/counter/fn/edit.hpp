#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include <optional>
#include <utility>

namespace serakki::counter {
    struct Value;
}

namespace serakki::item {
    struct Items;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::counter {

    /* Reads one Counter's value and bounds at the current undo cursor. */
    [[nodiscard]] std::optional<serakki::counter::state::CounterState> current(
        const serakki::item::Items &items,
        serakki::slot::Slot item_slot,
        definition::Index counter_idx
    ) noexcept;

    /* Applies a delta with bounds and issues a revision only when the Counter changes. */
    std::optional<std::pair<serakki::counter::state::CounterState, serakki::counter::state::CounterState>> change(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        definition::Index counter_idx,
        serakki::counter::Value delta
    );

    /* Sets or inserts an admitted Counter in UID order and journals its old state. */
    void set(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        serakki::uid::Uid uid,
        definition::Index counter_idx,
        serakki::counter::state::CounterState state
    );

} // namespace serakki::counter
