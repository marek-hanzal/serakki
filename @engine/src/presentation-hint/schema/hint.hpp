#pragma once

#include "session/presentation.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::presentation::hint {

/*
 * One fact eligible for the current publication. It borrows a pending
 * Fact and the visible placement origin, if any, until the read ends.
 * Materials come from the current or previously observed Board.
 */
struct Hint {
    const neon::Presentation::Fact &fact;
    serakki::uid::Uid source_material;
    serakki::uid::Uid target_material;
    const neon::Presentation::PlaceOriginFact::Origin *origin;
};

}
