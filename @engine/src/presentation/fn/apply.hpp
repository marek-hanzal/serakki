#pragma once

namespace serakki::presentation {

    struct Delta;
    struct State;

    /*
     * Publishes a prepared delta after commit. State has reserved space for
     * the admitted pending facts, so this step can complete without allocation.
     */
    void apply(State &state, Delta delta) noexcept;

} // namespace serakki::presentation
