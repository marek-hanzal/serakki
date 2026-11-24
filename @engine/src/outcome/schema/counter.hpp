#pragma once

#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Adds a signed amount to a Counter on the Outcome's subject. */
struct Counter {
    /* Definition of the Counter whose live value changes. */
    Compiled<definition::Reference> counter = definition::Reference{};

    /* Amount added before enforcing the subject's Counter bounds. */
    Compiled<serakki::counter::Value> delta = serakki::counter::Value{};
};

}
