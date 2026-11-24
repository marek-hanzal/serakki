#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/form.hpp"

#include <cstdint>

namespace serakki::outcome {

/* One branch of an Outcome. Sequences and rolls each compile to one branch. */
struct Choice {
    /* Maximum authored relative weight for one weighted branch. */
    static constexpr std::uint8_t kMaxWeight = 128;

    /* Optional Condition governing eligibility for weighted selection. */
    Compiled<definition::Reference> available = definition::Reference{};

    /* Relative share among eligible branches. */
    Compiled<std::uint8_t> weight = std::uint8_t{1};

    /* Tells the planner whether the entries refer to effects or rolls. */
    Compiled<Form> form = Form::sequence;

    /* Range in the matching Catalog table, in authored order. */
    Compiled<config::Slice> entries = config::Slice{};
};

}
