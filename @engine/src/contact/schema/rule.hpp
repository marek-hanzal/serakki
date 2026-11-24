#pragma once

#include "contact/schema/direction.hpp"
#include "outcome/schema/program_index.hpp"
#include "selector/schema/selector.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::contact {

    /*
     * Compiled Apply/Receive rule on an Item definition. Both a Drop and a
     * Move contact can select this rule and execute its two participant branches.
     */
    struct Rule {
        /* Authored identity used in contact results and failures. */
        uid::Uid uid = 0;

        /* Which participant supplies the rule and its Conditions. */
        Direction on = Direction::apply;

        /* Matches the rule owner's opposing participant. */
        selector::Selector selector{};

        /* Index of the optional Outcome in Config that uses the source as Self. */
        std::optional<outcome::ProgramIndex> dragged;

        /* Index of the optional Outcome in Config that uses the target as Self. */
        std::optional<outcome::ProgramIndex> receiver;
    };

} // namespace serakki::contact
