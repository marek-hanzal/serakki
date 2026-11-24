#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

/*
 * Callers construct and destroy ItemState by value. This header supplies
 * the complete element types for its Counter and Interval vectors.
 */
// IWYU pragma: no_forward_declare serakki::item::state::ItemCounterState
// IWYU pragma: no_forward_declare serakki::item::state::ItemIntervalState

namespace serakki::item::state {

    /**
     * State of one concrete Item instance at a particular moment in the World.
     * Checkpoint restore uses these values to place the Item, reinstate its
     * Counters and resume its Intervals. Command results also keep this state
     * before and after an interaction or just before removal, so events and the
     * detail view can describe the Item after its live slot has been retired.
     *
     * The enclosing Session state carries Jobs and Inventory Spaces separately and
     * attaches them to the Item by its runtime identity.
     */
    struct ItemState {
        /**
         * Stable identity of this Item instance. Jobs and owned Spaces use it
         * to resolve their exact owner when the World is restored.
         */
        identity::Identity id = 0;

        /**
         * Revision of the Item at the time represented here. Commands compare
         * it with the current revision to reject interactions based on stale data.
         */
        identity::Identity revision = 0;

        /**
         * Identity of an active interaction hold. Zero denotes the unheld state.
         * Live reads can carry the hold for validation and command results.
         * The durable checkpoint writer emits the unheld state.
         */
        identity::Identity hold = 0;

        /**
         * UID of the authored Item definition. Restore resolves this UID through
         * Config so the instance regains its artwork, rules and Production lines.
         */
        serakki::uid::Uid def_uid = 0;

        /**
         * Space identity and coordinates of the Item's Board cell. Restore uses
         * the coordinates to rebuild occupancy. Removal records keep the last
         * cell so a watched detail can follow a successor occupying that cell.
         */
        board::location::Location location{};

        /**
         * Per-Item Counter values and effective bounds, keyed by Counter UID.
         * Optional presence preserves the difference between an omitted collection
         * and an explicitly present empty collection.
         */
        std::optional<std::vector<ItemCounterState>> counters;

        /**
         * Remaining time for each authored Interval on this Item. Restore uses
         * the saved remaining times to schedule future firings at the same phase.
         * Items with no Intervals omit the schedule.
         */
        std::optional<std::vector<ItemIntervalState>> schedule;
    };

} // namespace serakki::item::state
