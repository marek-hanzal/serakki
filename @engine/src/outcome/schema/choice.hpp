#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"
#include "outcome/schema/form.hpp"

#include <cstdint>

namespace serakki::outcome {

    /* One branch of an Outcome. Sequences and rolls each compile to one branch. */
    struct Choice {
        /* Maximum authored relative weight for one weighted branch. */
        static constexpr std::uint8_t kMaxWeight = 128;

        /* Index of the author's optional Condition for weighted selection. */
        definition::Index available_idx = definition::kNoIndex;

        /* Construct admits the relative weight so selection can sum it directly. */
        std::uint8_t weight = 1;

        /* Selects the effects or rolls table for this branch. */
        Form form = Form::sequence;

        /* Range in the matching Catalog table, in authored order. */
        config::Slice entries{};
    };

} // namespace serakki::outcome
