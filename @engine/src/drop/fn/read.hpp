#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::drop {
    struct SemanticCommand;
    struct ExactCommand;
} // namespace serakki::drop

namespace serakki::drop::skb3 {

    /*
     * Reads a Drop whose participants are identified by Item IDs, definition
     * UIDs and Board locations. The enclosing command supplies the hold.
     */
    serakki::drop::SemanticCommand read_semantic(
        serakki::skb3::Reader &reader,
        serakki::identity::Identity hold
    ) noexcept;

    /* Reads a Drop whose source and present occupant also carry exact revisions. */
    serakki::drop::ExactCommand read_exact(serakki::skb3::Reader &reader) noexcept;

} // namespace serakki::drop::skb3
