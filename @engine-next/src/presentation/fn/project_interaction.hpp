#pragma once

#include "failure/schema/failure.hpp"
#include "presentation/schema/lease.hpp"
#include "presentation/schema/publication.hpp"
#include "world/service/world_read.hpp"

#include <expected>

namespace serakki::inline next {
    // The interaction a lease shows: why it stopped, or the drop kind a release on
    // its target would produce now with the Items simple mode suggests as
    // contacts. A source that no longer stands as lifted shows nothing.
    [[nodiscard]] std::expected<Nullable<InteractionView>, Failure> project_interaction(const WorldRead &read,
                                                                                        const Lease &lease,
                                                                                        bool simple);
} // namespace serakki::inline next
