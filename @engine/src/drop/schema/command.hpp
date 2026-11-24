#pragma once

#include "drop/schema/exact_command.hpp"
#include "drop/schema/semantic_command.hpp"

#include <variant>

namespace serakki::drop {

    /*
     * Drop intent from a Board gesture or an exact revision-bound command.
     */
    using Command = std::variant<SemanticCommand, ExactCommand>;

} // namespace serakki::drop
