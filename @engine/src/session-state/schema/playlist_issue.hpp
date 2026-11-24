#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::session::state {

    /*
     * The saved background playlist selects a nonzero UID absent from
     * Config. The UID identifies the selection that restore cannot resume.
     */
    struct PlaylistIssue {
        uid::Uid playlist = 0;
    };

} // namespace serakki::session::state
