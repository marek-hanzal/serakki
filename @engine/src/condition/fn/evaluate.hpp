#pragma once

#include "condition/schema/result.hpp"
#include "definition/schema/index.hpp"

namespace serakki::definition {
struct Reference;
}

namespace serakki::condition {

struct Context;
struct Scratch;

/*
 * Evaluates a compiled reference against the pinned context. The UID and
 * owning definition must agree with the program it resolves to. Request an
 * explanation when the caller can display the blocking rule's hint.
 */
[[nodiscard]] Result evaluate(definition::Reference reference, const Context &context, Scratch &scratch, bool explain = false);

/*
 * Evaluates a Condition whose index was already bound to the author during
 * Config compilation. The same snapshot and witness rules apply.
 */
[[nodiscard]] Result evaluate(definition::Index index, const Context &context, Scratch &scratch, bool explain = false);

}
