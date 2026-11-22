#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::interaction::view {
struct Target;
}

namespace serakki::skb3 {
struct Reader;
}

namespace neon {
struct SemanticDropCommand;
struct ExactDropCommand;
}

namespace serakki::skb3::drop {

/*
 * Reads Drop inputs and the target shared with interaction.target. A
 * semantic target names its occupant by identity and definition. The
 * exact variant reads revisions for the source and a present occupant.
 */
serakki::interaction::view::Target read_target(Reader &reader) noexcept;
neon::SemanticDropCommand read_semantic(Reader &reader, serakki::identity::Identity hold) noexcept;
neon::ExactDropCommand read_exact(Reader &reader) noexcept;

}
