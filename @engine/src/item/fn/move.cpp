#include "item/fn/move.hpp"

#include "board-index/fn/edit.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/fn/issue.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/link_space.hpp"
#include "item/fn/revise.hpp"
#include "item/schema/items.hpp"
#include "location/schema/coordinate.hpp"
#include "population/fn/edit.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/move_snapshot.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"

#include <cstdint>
#include <memory>
#include <stdexcept>
#include <vector>

namespace serakki::item {

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void move(
        serakki::session::Session &session,
        Slot item_slot,
        Slot new_space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y,
        bool bump_revision
    ) {
        const Slot old_space = session.items.space_slots[item_slot];
        const auto old_location = session.items.locations[item_slot];

        if (old_space == new_space_slot && old_location.x <= UINT32_MAX && old_location.y <= UINT32_MAX &&
            x <= UINT32_MAX && y <= UINT32_MAX) {
            const Identity next_rev = bump_revision ? serakki::identity::issue(session.identity_cursor) : 0;
            if (session.journal.transaction_depth > 0 && !session.journal.applying) {
                session.journal.entries.push_back(
                    {
                        .operation = undo::Operation::move_same_space,
                        .restore_revision = bump_revision,
                        .slot = item_slot,
                        .payload =
                            {
                                .move =
                                    {
                                        .revision = session.items.revisions[item_slot],
                                        .x = static_cast<std::uint32_t>(old_location.x),
                                        .y = static_cast<std::uint32_t>(old_location.y),
                                    },
                            },
                    }
                );
            }
            serakki::board::index::erase(session.spaces, session.items, session.config->spaces, item_slot);
            session.items.locations[item_slot].x = x;
            session.items.locations[item_slot].y = y;
            serakki::board::index::insert(session.spaces, session.items, session.config->spaces, item_slot);
            if (bump_revision) {
                session.items.revisions[item_slot] = next_rev;
            }
            session.dirty = true;
            return;
        }

        const Slot old_previous = session.items.previous_in_space[item_slot];
        const Slot old_next = session.items.next_in_space[item_slot];
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.moves.size());
            session.journal.moves.push_back({old_space, old_previous, old_next, old_location.x, old_location.y});
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::move_cross_space,
                    .slot = item_slot,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }

        serakki::board::index::erase(session.spaces, session.items, session.config->spaces, item_slot);
        if (old_space != new_space_slot) {
            serakki::population::decrement(
                session.population,
                session.spaces,
                session.config->items,
                old_space,
                session.items.definitions[item_slot]
            );
            serakki::item::unlink_space(session.items, session.spaces, item_slot);
            session.items.space_slots[item_slot] = new_space_slot;
            session.items.locations[item_slot].space = session.spaces.rows[new_space_slot].id;
            /* The destination Space follows World insertion order. */
            const std::uint64_t order_key = session.items.order_keys[item_slot];
            const Slot tail = session.spaces.rows[new_space_slot].item_tail;
            Slot next = kNoSlot;
            Slot prev = tail;
            if (tail != kNoSlot && session.items.order_keys[tail] > order_key) {
                next = session.spaces.rows[new_space_slot].item_head;
                while (next != kNoSlot && session.items.order_keys[next] < order_key) {
                    next = session.items.next_in_space[next];
                }
                prev = (next == kNoSlot) ? tail : session.items.previous_in_space[next];
            }
            serakki::item::link_space(session.items, session.spaces, item_slot, new_space_slot, prev, next);
            serakki::population::increment(
                session.population,
                session.spaces,
                session.config->items,
                new_space_slot,
                session.items.definitions[item_slot]
            );
        }
        session.items.locations[item_slot].x = x;
        session.items.locations[item_slot].y = y;
        serakki::board::index::insert(session.spaces, session.items, session.config->spaces, item_slot);
        if (bump_revision) {
            (void)serakki::item::revise(session, item_slot);
        }
        session.dirty = true;
    }

    void swap(serakki::session::Session &session, Slot first_slot, Slot second_slot) {
        if (first_slot == second_slot ||
            session.items.space_slots[first_slot] != session.items.space_slots[second_slot]) {
            throw std::logic_error("Swap requires two distinct Items in the same Board.");
        }
        const Identity first_revision = serakki::identity::issue(session.identity_cursor);
        const Identity second_revision = serakki::identity::issue(session.identity_cursor);
        serakki::undo::log(
            session.journal,
            undo::Entry{
                .operation = undo::Operation::item_swap,
                .slot = first_slot,
                .payload =
                    {
                        .swap =
                            {
                                .revision = session.items.revisions[first_slot],
                                .other_revision = session.items.revisions[second_slot],
                                .other_slot = second_slot,
                            },
                    },
            }
        );
        serakki::board::index::swap(session.spaces, session.items, session.config->spaces, first_slot, second_slot);
        session.items.revisions[first_slot] = first_revision;
        session.items.revisions[second_slot] = second_revision;
        session.dirty = true;
    }

} // namespace serakki::item
