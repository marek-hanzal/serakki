#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::command::result {

/*
 * Reports the started Job and progress at command settlement.
 */
struct JobSnapshot {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner = 0;
    serakki::uid::Uid recipe = 0;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

}
