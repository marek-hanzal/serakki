#pragma once

#include "artwork/schema/alternative.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::artwork {

    /*
     * The compiled Material choices of an Item definition, shared by Board
     * and Detail projection. A live Item supplies the context for selection.
     */
    struct Definition {
        /* Base Material for a removed Item or an Item with no active alternative. */
        serakki::uid::Uid material_uid = 0;

        /* Authored order is selection priority. The first active Condition wins. */
        std::vector<Alternative> alternatives;
    };

} // namespace serakki::artwork
