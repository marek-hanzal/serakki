#pragma once

namespace serakki::presentation {

    struct State;

    /*
     * Requests a new baseline and clears the incremental facts. Navigation
     * resumes once the host acknowledges this baseline's revision.
     */
    void reset(State &state);

} // namespace serakki::presentation
