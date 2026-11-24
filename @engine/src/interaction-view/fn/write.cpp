#include "interaction-view/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/select.hpp"
#include "definition/schema/index.hpp"
#include "drop/fn/classify.hpp"
#include "drop/schema/plan.hpp"
#include "drop/schema/semantic_command.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "identity/schema/identity.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"
#include "item-reference/schema/board.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <vector>

namespace serakki::interaction::view::skb3 {

    namespace wire = serakki::skb3;

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    using serakki::interaction::view::Invalidation;

    void write(
        serakki::skb3::Writer &writer,
        const serakki::session::Session &session,
        const serakki::interaction::view::View &inter,
        bool simple_mode
    ) {
        if (inter.invalidated != serakki::interaction::view::Invalidation::none) {
            wire::writer::boolean(writer, true);
            wire::writer::u8(writer, 0);
            wire::writer::varint(writer, inter.id);
            wire::writer::u8(writer, inter.invalidated == serakki::interaction::view::Invalidation::moved ? 0U : 1U);
            return;
        }
        const Slot src = serakki::item::find(session.items, inter.source.id);
        if (src == kNoSlot ||
            serakki::item::definition_uid(session.items, session.config->items, src) != inter.source.def_uid) {
            wire::writer::boolean(writer, false);
            return;
        }
        wire::writer::boolean(writer, true);
        wire::writer::u8(writer, 1);
        wire::writer::varint(writer, inter.id);
        wire::writer::varint(writer, inter.source.id);
        wire::writer::varint(writer, inter.target_rev);
        wire::writer::boolean(writer, inter.target.has_value());
        if (inter.target) {
            const auto plan = serakki::drop::classify(
                session,
                serakki::drop::SemanticCommand{inter.hold, inter.source, inter.target->location, inter.target->occupant}
            );
            wire::writer::u8(writer, static_cast<std::uint8_t>(plan.kind));
        }
        wire::writer::boolean(writer, simple_mode);
        std::vector<Identity> candidates;
        if (simple_mode) {
            const auto &config = *session.config;
            const definition::Index src_def = session.items.definitions[src];
            if (const Slot sp_slot = serakki::space::find(session.spaces, inter.source.location.space);
                sp_slot != kNoSlot) {
                for (Slot s = session.spaces.rows[sp_slot].item_head; s != kNoSlot;
                     s = session.items.next_in_space[s]) {
                    if (s != src && session.items.holds[s] == 0 &&
                        serakki::contact::select(config, src_def, session.items.definitions[s])) {
                        candidates.push_back(session.items.ids[s]);
                    }
                }
            }
        }
        wire::writer::varint(writer, candidates.size());
        for (Identity cid : candidates) {
            wire::writer::varint(writer, cid);
        }
    }

} // namespace serakki::interaction::view::skb3
