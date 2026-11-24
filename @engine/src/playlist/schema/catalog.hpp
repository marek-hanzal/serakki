#pragma once

#include "uid/schema/uid.hpp"

#include <unordered_set>

namespace serakki::playlist {

    /*
     * The playlist identities available to one Session. Config uses them to
     * admit authored Outcomes and saved selections. The host owns playback.
     */
    struct Catalog {
        /* UIDs that a Playlist Outcome or a checkpoint can select. */
        std::unordered_set<uid::Uid> uids;

        /* The selection for a fresh Session. Zero starts in silence. */
        uid::Uid default_uid = 0;
    };

} // namespace serakki::playlist
