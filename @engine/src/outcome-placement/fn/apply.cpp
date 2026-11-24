#include "outcome-placement/fn/apply.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/fn/move.hpp"
#include "item/fn/revise.hpp"
#include "item/schema/items.hpp"
#include "outcome-placement/fn/resolve.hpp"
#include "outcome-placement/schema/target.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome-plan/schema/placement.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "placement/fn/plan.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-destination/schema/kind.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace serakki::outcome::placement {

    using DestinationKind = serakki::space::destination::Kind;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::grid::Position;
    using serakki::identity::Identity;
    using serakki::session::Session;
    using serakki::slot::Slot;

    namespace {

        /*
         * A relocation must leave every owner in the destination's Inventory
         * ancestry outside the subtree rooted at Self.
         */
        bool contains_owner_in_ancestry(const Session &session, Identity self_id, Slot space_slot) {
            std::uint32_t depth = 0;
            const auto &spaces = session.spaces;
            const auto &items = session.items;
            while (space_slot != kNoSlot && spaces.rows[space_slot].owner_id != 0) {
                if (++depth > spaces.live_count) {
                    throw std::logic_error("Inventory containment cycle.");
                }
                const Identity owner_id = spaces.rows[space_slot].owner_id;
                if (owner_id == self_id) {
                    return true;
                }
                const Slot owner_slot = serakki::item::find(items, owner_id);
                if (owner_slot == kNoSlot) {
                    throw std::logic_error("Inventory owner missing.");
                }
                space_slot = items.space_slots[owner_slot];
            }
            return false;
        }

    } // namespace

    Status apply(
        Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Placement &effect,
        definition::Index expected_definition,
        serakki::random::State &random,
        serakki::placement::Scratch &scratch
    ) {
        const auto &items = session.items;
        Slot self_slot = kNoSlot;
        if (effect.is_self) {
            self_slot = serakki::item::find(items, effect.self_id);
            if (self_slot == kNoSlot || items.definitions[self_slot] != expected_definition) {
                return {};
            }
            if (items.holds[self_slot] != 0) {
                return std::unexpected(serakki::outcome::held(effect.self_id));
            }
        } else if (effect.dest && effect.dest->kind == DestinationKind::inventory && effect.dest->owner_is_self &&
                   serakki::item::find(items, effect.dest->owner_id) == kNoSlot) {
            return {};
        }

        auto resolved = resolve(session, records, effect);
        if (!resolved) {
            return std::unexpected(std::move(resolved.error()));
        }
        if (!*resolved) {
            return {};
        }
        const auto &target = **resolved;

        if (effect.is_self && contains_owner_in_ancestry(session, effect.self_id, target.space_slot)) {
            return std::unexpected(
                Refusal{DestinationRefusal{DestinationRefusal::Reason::self_inventory}, "self-inventory"}
            );
        }

        const auto &destination = session.spaces.rows[target.space_slot];
        const std::optional<Position> ignored_location =
            effect.is_self && items.space_slots[self_slot] == target.space_slot
                ? std::optional<Position>{items.locations[self_slot]}
                : std::nullopt;
        const auto cells = serakki::placement::plan(
            destination,
            session.config->spaces.entries[destination.active_def],
            target.anchor,
            effect.placement,
            effect.quantity,
            ignored_location,
            random,
            scratch
        );
        if (!cells) {
            if (effect.dest) {
                return std::unexpected(Refusal{DestinationRefusal{DestinationRefusal::Reason::full}, "full"});
            }
            return std::unexpected(Refusal{FullRefusal{}, "board:full"});
        }

        const Identity space_id = destination.id;
        if (effect.is_self) {
            const Position cell = (*cells)[0];
            const BoardLocation previous = items.locations[self_slot];
            const BoardLocation next{cell, space_id};
            const auto uid = serakki::item::definition_uid(session.items, session.config->items, self_slot);
            if (previous == next) {
                (void)serakki::item::revise(session, self_slot);
            } else {
                serakki::item::move(session, self_slot, target.space_slot, cell.x, cell.y, true);
            }
            serakki::record::append(
                records,
                serakki::item::record::PlaceRecord{effect.self_id, uid, previous, next, effect.self_id}
            );
        } else {
            for (const Position cell : *cells) {
                const Slot spawned =
                    serakki::item::create(session, effect.item.index, target.space_slot, cell.x, cell.y);
                serakki::record::append(
                    records,
                    serakki::item::record::SpawnRecord{items.ids[spawned],
                                                       effect.item.uid,
                                                       effect.origin_item,
                                                       {cell, space_id}}
                );
            }
        }
        return {};
    }

} // namespace serakki::outcome::placement
