#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::interaction::view {
struct Target;
}

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::drop {
struct SemanticCommand;
struct ExactCommand;
}

namespace serakki::skb3::drop {

/*
 * Reads Drop inputs and the target shared with interaction.target. A
 * semantic target names its occupant by identity and definition. The
 * exact variant reads revisions for the source and a present occupant.
 */
serakki::interaction::view::Target read_target(Reader &reader) noexcept;
serakki::drop::SemanticCommand read_semantic(Reader &reader, serakki::identity::Identity hold) noexcept;
serakki::drop::ExactCommand read_exact(Reader &reader) noexcept;

}
