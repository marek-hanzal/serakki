#pragma once

#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::condition {
struct Scratch;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::artwork {

/*
 * Chooses the material for a live Item. The first matching Artwork
 * alternative in authored order wins, with the base material as the default.
 */
[[nodiscard]] serakki::uid::Uid material(
    serakki::runtime::Runtime &runtime, serakki::slot::Slot item_slot, serakki::condition::Scratch &scratch
);

}
