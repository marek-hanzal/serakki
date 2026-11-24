#pragma once

#include "identity/schema/identity.hpp"
#include "definition/schema/reference.hpp"

namespace serakki::outcome::plan {

/* Copies a Counter from Self's last Replace capture to its live successor. */
struct Transfer {
    /* Original Self identity used to match the Replace in this plan. */
    serakki::identity::Identity owner_id = 0;

    /* Counter to copy, including its captured limits. */
    definition::Reference counter{};
};

}
