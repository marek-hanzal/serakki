#pragma once

#include "definition/schema/def_ref.hpp"

namespace serakki::outcome::plan {

/* Selects the active playlist during application. */
struct Playlist {
    /* Authored playlist reference used by the Runtime writer. */
    neon::DefRef playlist{};
};

}
