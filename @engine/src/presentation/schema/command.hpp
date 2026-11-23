#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <span>

namespace serakki::record {
class Records;
}

namespace serakki::presentation {

/*
 * Borrowed records and sequence bounds for one command being settled.
 * Preparation reads them synchronously while the savepoint is still open.
 */
struct Command {
    /* Full command records, also used to recover original Item locations. */
    const serakki::record::Records &records;

    /* Selected record indices in the order exposed to the host. */
    std::span<const std::uint32_t> published;

    /* Current Space identity before the command. */
    serakki::identity::Identity before_space;

    /* Active definition of the current Space before the command. */
    serakki::uid::Uid before_definition;

    /* Greatest identity already issued before the command began. */
    serakki::identity::Identity base_cursor;

    /* Sequence the pending facts and navigation will carry after commit. */
    std::uint64_t sequence;

    /* Simulation steps contributed by this command. */
    std::uint64_t steps;
};

}
