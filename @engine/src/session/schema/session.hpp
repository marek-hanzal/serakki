#pragma once

#include "board-view/schema/notice.hpp"
#include "condition/schema/scratch.hpp"
#include "config/schema/config.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/schema/state.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-state/schema/item_state.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome/schema/scratch.hpp"
#include "placement/schema/scratch.hpp"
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
#include "runtime/service/runtime.hpp"
#include "simulation/schema/scratch.hpp"

#include <cstdint>
#include <memory>
#include <vector>

namespace serakki::config {
struct Config;
}

namespace serakki::session {

/*
 * Root of one engine instance. The host owns it at a stable address.
 * Field order keeps Config alive for Runtime and shared buffers alive
 * for the Outcome workspace that borrows them.
 */
struct Session {
    /* Compiled definitions shared by live gameplay and all projections. */
    const std::unique_ptr<const config::Config> config;

    /* Live Spaces, Items and Jobs, with their indexes and undo journal. */
    runtime::Runtime runtime;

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
    random::State random;

    /* Orders committed Runtime writes, published records and RNG changes. */
    std::uint64_t sequence = 0;

    /* Active host preference copied into each command Draft. */
    bool simple_mode = false;

    /* Command records and the selected indices to encode in its reply. */
    record::Records records{};
    std::vector<std::uint32_t> published_records{};
    record::Scratch record_scratch{};
};

}
