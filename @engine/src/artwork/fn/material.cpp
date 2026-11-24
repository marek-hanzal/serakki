#include "artwork/fn/material.hpp"

#include "artwork/schema/alternative.hpp"
#include "artwork/schema/definition.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <vector>

namespace serakki::artwork {

    serakki::uid::Uid material(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        serakki::condition::Scratch &scratch
    ) {
        const auto &item = session.config->items.entries[session.items.definitions[item_slot]];
        const auto &artwork = item.artwork;
        for (const auto &alternative : artwork.alternatives) {
            if (serakki::condition::evaluate(
                    alternative.condition_index,
                    serakki::condition::live(session, item_slot),
                    scratch
                )
                    .active) {
                return alternative.material_uid;
            }
        }
        return artwork.material_uid;
    }

} // namespace serakki::artwork
