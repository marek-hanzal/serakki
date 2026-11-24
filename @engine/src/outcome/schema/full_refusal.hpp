#pragma once

namespace serakki::outcome {

    /*
     * A placement using its ordinary Board found no eligible cell. The
     * effect's caller can report a full Board without a named destination.
     */
    struct FullRefusal {};

} // namespace serakki::outcome
