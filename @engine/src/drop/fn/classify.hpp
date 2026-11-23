#pragma once

#include "drop/schema/plan.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::drop {

struct ExactCommand;
struct SemanticCommand;

/*
 * Resolves the declared source and occupant against the live Board. The
 * semantic form checks Item definitions and the exact form checks revisions.
 * Preview reads the decision, while execution uses the resolved slots and
 * rule from the same classifier after releasing its hold.
 */
[[nodiscard]] Plan classify(const serakki::runtime::Runtime &runtime, const SemanticCommand &command);
[[nodiscard]] Plan classify(const serakki::runtime::Runtime &runtime, const ExactCommand &command);

}
