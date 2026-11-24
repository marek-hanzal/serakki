#include "outcome-placement/fn/resolve.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "outcome-placement/schema/target.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome-plan/schema/placement.hpp"
#include "outcome/schema/refusal.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-destination/fn/ensure.hpp"
#include "space-destination/schema/kind.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <expected>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace serakki::outcome::placement {

    using DestinationKind = serakki::space::destination::Kind;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    std::expected<std::optional<Target>, Refusal> resolve(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Placement &effect
    ) {
        if (effect.target) {
            auto space = serakki::space::destination::ensure(session, records, effect.target->space, 0);
            if (!space) {
                return std::unexpected(std::move(space.error()));
            }
            return Target{*space, {effect.target->x, effect.target->y}};
        }

        const auto &spaces = session.spaces;
        if (!effect.dest) {
            const Slot space_slot = serakki::space::find(spaces, effect.anchor.space);
            if (space_slot == kNoSlot) {
                return std::nullopt;
            }
            return Target{space_slot, effect.anchor};
        }

        const auto &destination = *effect.dest;
        const auto &items = session.items;
        Slot space_slot = kNoSlot;
        switch (destination.kind) {
        case DestinationKind::parent: {
            const Slot inventory_slot = serakki::space::find(spaces, destination.captured_space);
            const Slot owner_slot = inventory_slot != kNoSlot && spaces.rows[inventory_slot].owner_id != 0
                                        ? serakki::item::find(items, spaces.rows[inventory_slot].owner_id)
                                        : kNoSlot;
            if (owner_slot == kNoSlot) {
                return std::unexpected(
                    Refusal{DestinationRefusal{DestinationRefusal::Reason::missing_owner}, "missing-owner"}
                );
            }
            return Target{items.space_slots[owner_slot], items.locations[owner_slot]};
        }
        case DestinationKind::previous:
            if (destination.captured_space != 0) {
                space_slot = serakki::space::find(spaces, destination.captured_space);
            }
            if (space_slot == kNoSlot) {
                return std::unexpected(
                    Refusal{DestinationRefusal{DestinationRefusal::Reason::missing_previous}, "missing-previous"}
                );
            }
            break;
        case DestinationKind::global: {
            auto space = serakki::space::destination::ensure(session, records, destination.space, 0);
            if (!space) {
                return std::unexpected(std::move(space.error()));
            }
            space_slot = *space;
            break;
        }
        case DestinationKind::inventory: {
            if (serakki::item::find(items, destination.owner_id) != kNoSlot) {
                auto space =
                    serakki::space::destination::ensure(session, records, destination.space, destination.owner_id);
                if (!space) {
                    return std::unexpected(std::move(space.error()));
                }
                if (*space != kNoSlot) {
                    space_slot = *space;
                    break;
                }
            }
            return std::unexpected(
                Refusal{DestinationRefusal{DestinationRefusal::Reason::missing_owner}, "missing-owner"}
            );
        }
        }

        const auto &definition = session.config->spaces.entries[spaces.rows[space_slot].active_def];
        return Target{space_slot, {definition.width / 2U, definition.height / 2U}};
    }

} // namespace serakki::outcome::placement
