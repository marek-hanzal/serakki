#pragma once

#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"

#include <cstdint>
#include <optional>

namespace serakki::detail::subject {

    /*
     * A watch follows this Item's identity. The last Item snapshot and its
     * retirement sequence keep that Detail readable until the watch closes.
     */
    struct Subject {
        serakki::identity::Identity item_id = 0;
        std::optional<serakki::item::state::ItemState> removed;
        std::uint64_t removed_at = 0;
    };

} // namespace serakki::detail::subject
