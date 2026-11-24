#pragma once

namespace serakki::outcome {

    /*
     * An Order could not start a Job. The candidate-specific admission details
     * are local to Order, which can try another owner before refusing the effect.
     */
    struct OrderRefusal {};

} // namespace serakki::outcome
