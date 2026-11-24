#include "retirement/fn/retire.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/fn/capture.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/schema/jobs.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "retirement/schema/aborted_job.hpp"
#include "retirement/schema/report.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/fn/lifecycle.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/item_snapshot.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "undo/schema/snapshot_index.hpp"
#include "undo/schema/space_snapshot.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <utility>
#include <vector>

namespace serakki::retirement {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::uid::Uid;
    using BoardLocation = serakki::board::location::Location;

    namespace {

        /* Retires an Inventory, its descendants and any navigation reference to it. */
        void retire_space(serakki::session::Session &session, Slot space_slot, Report &report, Uid home_uid);

    } // namespace

    void retire_item(serakki::session::Session &session, Slot root_slot, retirement::Report &report, Uid home_uid) {
        if (session.items.ids[root_slot] == 0) {
            return;
        }

        const Identity id = session.items.ids[root_slot];
        const Uid def_uid = session.config->items.entries[session.items.definitions[root_slot]].uid;
        const BoardLocation loc = session.items.locations[root_slot];
        report.items.push_back(
            serakki::item::state::capture(session.items, session.config->items, session.header, root_slot, true)
        );
        report.item_orders.push_back(session.items.order_keys[root_slot]);
        const Slot jslot = session.items.job_slots[root_slot];
        if (jslot != kNoSlot) {
            const auto &jr = session.jobs.rows[jslot];
            report.aborted_jobs.push_back(
                {loc.space, jr.id, id, def_uid, session.config->recipes.entries[jr.recipe_idx].uid}
            );
            serakki::job::erase(session, jslot);
        }
        vector::Vector<Slot, 4> owned_spaces;
        for (Slot space_slot = serakki::space::first_owned(session.spaces, id); space_slot != kNoSlot;
             space_slot = session.spaces.rows[space_slot].owner_next) {
            vector::push_back(owned_spaces, space_slot);
        }
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.items.size());
            session.journal.items.push_back(serakki::item::snapshot(session.items, root_slot));
            serakki::undo::log(
                session.journal,
                undo::Entry{
                    .operation = undo::Operation::destroy_item,
                    .slot = root_slot,
                    .payload = {.snapshot_index = snapshot_index},
                }
            );
        }
        serakki::item::erase(session, root_slot, true);
        for (Slot space_slot : vector::view(owned_spaces)) {
            if (session.spaces.rows[space_slot].alive) {
                retire_space(session, space_slot, report, home_uid);
            }
        }
        session.dirty = true;
    }

    retirement::Report retire(serakki::session::Session &session, Slot root_slot, Uid home_uid) {
        retirement::Report report{};
        serakki::retirement::retire_item(session, root_slot, report, home_uid);
        /* Root item stays first; sort all descendant removals once in Session row order (`session.items.order_keys`).
         */
        if (report.items.size() > 2) {
            std::vector<std::size_t> idx(report.items.size() - 1);
            for (std::size_t i = 0; i < idx.size(); ++i) {
                idx[i] = i + 1;
            }
            std::ranges::sort(idx, [&](std::size_t a, std::size_t b) {
                return report.item_orders[a] < report.item_orders[b];
            });
            std::vector<serakki::item::state::ItemState> sorted_items;
            std::vector<std::uint64_t> sorted_orders;
            sorted_items.reserve(report.items.size());
            sorted_orders.reserve(report.item_orders.size());
            sorted_items.push_back(std::move(report.items[0]));
            sorted_orders.push_back(report.item_orders[0]);
            for (std::size_t i : idx) {
                sorted_items.push_back(std::move(report.items[i]));
                sorted_orders.push_back(report.item_orders[i]);
            }
            report.items = std::move(sorted_items);
            report.item_orders = std::move(sorted_orders);
        }
        return report;
    }

    namespace {

        void retire_space(
            serakki::session::Session &session,
            Slot space_slot,
            retirement::Report &report,
            Uid home_uid
        ) {
            vector::Vector<Slot, 16> children;
            for (Slot item_slot = session.spaces.rows[space_slot].item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                vector::push_back(children, item_slot);
            }
            for (Slot item_slot : vector::view(children)) {
                if (session.items.ids[item_slot] != 0) {
                    serakki::retirement::retire_item(session, item_slot, report, home_uid);
                }
            }

            const Identity destroyed_id = session.spaces.rows[space_slot].id;
            const Uid destroyed_def_uid =
                session.config->spaces.entries[session.spaces.rows[space_slot].active_def].uid;

            if (session.header.previous_space == destroyed_id) {
                serakki::space::navigation::set_previous(session, 0);
            }

            if (session.journal.transaction_depth > 0 && !session.journal.applying) {
                const auto snapshot_index = static_cast<undo::SnapshotIndex>(session.journal.spaces.size());
                session.journal.spaces.push_back(serakki::space::snapshot(session.spaces, space_slot));
                serakki::undo::log(
                    session.journal,
                    undo::Entry{
                        .operation = undo::Operation::destroy_space,
                        .slot = space_slot,
                        .payload = {.snapshot_index = snapshot_index},
                    }
                );
            }
            serakki::space::erase(session, space_slot, true);

            if (session.header.current_space == destroyed_id) {
                const Slot home_slot = serakki::space::address::find(session.spaces.by_address, {0, home_uid});
                if (home_slot == kNoSlot) {
                    throw error::make(
                        WireErrorCode::space_not_found,
                        {{FailureField::space_uid, home_uid}},
                        "Home Space is missing during evacuation."
                    );
                }
                const Identity home_id = session.spaces.rows[home_slot].id;
                serakki::space::navigation::set_current(session, home_id);
                if (!report.evacuated_from) {
                    report.evacuated_from = destroyed_id;
                    report.evacuated_to = home_id;
                    report.evacuated_def = destroyed_def_uid;
                }
            }
            session.dirty = true;
        }

    } // namespace

} // namespace serakki::retirement
