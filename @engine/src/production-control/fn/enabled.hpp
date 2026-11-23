#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

#include <optional>

namespace serakki::condition {
struct Scratch;
}

namespace serakki::session {
struct Session;
}

namespace serakki::production::control {

/*
 * Checks whether the UI can control this Recipe on its live owner. A cancel
 * targets the exact active Job. Paid work can still be controlled when its
 * Available gate closes, provided the other gates admit the control.
 */
[[nodiscard]] bool enabled(
    serakki::session::Session &session,
    serakki::slot::Slot owner_slot,
    neon::DefIdx recipe_index,
    std::optional<serakki::identity::Identity> job_id,
    serakki::condition::Scratch &scratch
);

}
