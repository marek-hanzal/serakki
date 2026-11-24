#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::outcome {

    /*
     * A Space required by an effect could not resolve. References let callers
     * report the specific instance or definition that the effect required.
     */
    struct SpaceRefusal {
        /* Live Space identity, when the effect addressed an instance. */
        identity::Identity space = 0;

        /* Authored Space UID, when the effect addressed a definition. */
        uid::Uid definition_uid = 0;
    };

} // namespace serakki::outcome
