#pragma once

#include "board-location/schema/location.hpp"
#include "flat-map/schema/entry.hpp"

#include "board-view/schema/notice.hpp"
#include "condition/schema/scratch.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "interval/schema/schedule.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/items.hpp"
#include "item/schema/order_key.hpp"
#include "job/schema/jobs.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
#include "population/schema/population.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/navigation.hpp"
#include "presentation/schema/scratch.hpp"
#include "presentation/schema/state.hpp"
#include "production-input/schema/claim.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/scratch.hpp"
#include "production-input/schema/source.hpp"
#include "random/schema/state.hpp"
#include "record/schema/records.hpp"
#include "record/schema/scratch.hpp"
#include "session/schema/header.hpp"
#include "simulation/schema/scratch.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space/schema/spaces.hpp"
#include "undo/schema/journal.hpp"

#include <cstdint>
#include <memory>
#include <vector>

namespace serakki::session {

    /*
     * Root of one engine instance. The host owns it at a stable address.
     * Field order lets the Outcome workspace borrow the buffers it reuses.
     * Semantic writers keep live values, indexes and journal entries in sync.
     */
    struct Session {
        /* Compiled definitions shared by live gameplay and all projections. */
        const std::unique_ptr<const config::Config> config;

        /* Scalar gameplay and phase state captured together by undo. */
        Header header{};

        /* Issued identities survive rollback. Item order keys define traversal across Spaces. */
        identity::Identity identity_cursor = 0;
        item::OrderKey next_order_key = 1;

        /* Tracks whether gameplay changed in the current draft. */
        bool dirty = false;

        /* Live slots, population counts and timing indexes. */
        space::Spaces spaces;
        item::Items items;
        population::Population population;
        job::Jobs jobs;
        interval::Schedule intervals;

        /* Slot buffer reused by the Job and Interval timing wheels. */
        slot::SlotVector scratch_wheel;

        /* Mutations and side snapshots for rollback and pinned reads. */
        undo::Journal journal;

        /* Reusable Condition reads shared by commands and queries. */
        condition::Scratch condition_scratch;

        /* Workspace for choosing material Items for Production. */
        production::input::Scratch input_scratch{};

        /* Workspace for selecting the effects of an Outcome. */
        outcome::plan::Scratch plan_scratch{};

        /* Cell search buffers shared by direct placement and Outcomes. */
        placement::Scratch placement_scratch{};

        /* Nested effects share the same buffers at every depth of a command. */
        outcome::Scratch outcome_scratch{condition_scratch, plan_scratch, placement_scratch};

        /* Reused lists of ready Jobs and due Interval owners during simulation. */
        simulation::Scratch simulation_scratch{};

        /* Host view, pending publication and the workspace used to prepare it. */
        presentation::State presentation{};
        presentation::Scratch presentation_scratch{};

        /* Current host gesture and the hold that may need cleanup on retirement. */
        interaction::State interaction{};

        /* Committed random stream. A rejected Draft discards its own draws. */
        random::State random{};

        /* Orders committed gameplay writes, published records and RNG changes. */
        std::uint64_t sequence = 0;

        /* Active host preference copied into each command Draft. */
        bool simple_mode = false;

        /* Command records and the selected indices to encode in its reply. */
        record::Records records{};
        std::vector<std::uint32_t> published_records{};
        record::Scratch record_scratch{};
    };

} // namespace serakki::session
