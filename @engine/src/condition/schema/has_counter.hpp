#pragma once

#include "definition/schema/def_ref.hpp"

namespace serakki::condition {

/* Tests membership on the live subject, regardless of the Counter's value. */
struct HasCounter {
    /* Admitted Counter definition to look for on the subject. */
    neon::DefRef counter{};
};

}
