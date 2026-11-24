#pragma once

// IWYU pragma: begin_exports
#include "contact/schema/refusal.hpp"
#include "outcome/schema/destination_refusal.hpp"
#include "outcome/schema/full_refusal.hpp"
#include "outcome/schema/held_refusal.hpp"
#include "outcome/schema/move_refusal.hpp"
#include "outcome/schema/order_refusal.hpp"
#include "outcome/schema/space_refusal.hpp"
// IWYU pragma: end_exports

#include <expected>
#include <string>
#include <variant> // IWYU pragma: export

namespace serakki::outcome {

    /*
     * Reason an effect could not run. Callers can roll back and retry or
     * translate the reason into a Failure when a command reports it.
     */
    struct Refusal {
        std::variant<
            HeldRefusal,
            OrderRefusal,
            MoveRefusal,
            FullRefusal,
            SpaceRefusal,
            DestinationRefusal,
            contact::Refusal>
            reason;

        /* Native diagnostic carried to a command failure if the caller reports one. */
        std::string message;
    };

    /* An effect completes or returns the refusal its caller needs to handle. */
    using Status = std::expected<void, Refusal>;

} // namespace serakki::outcome
