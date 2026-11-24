#pragma once

#include <expected>

namespace serakki::outcome {

    /*
     * An effect could not run. Callers roll back the enclosing transaction and
     * either skip it or report their own failure; no caller distinguishes the
     * cause, so the refusal carries none.
     */
    struct Refusal {};

    /* An effect completes or returns the refusal its caller needs to handle. */
    using Status = std::expected<void, Refusal>;

} // namespace serakki::outcome
