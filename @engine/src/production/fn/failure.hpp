#pragma once

namespace serakki::error {
    struct Failure;
}

namespace serakki::production {

    struct StartRefusal;

    /*
     * Converts a direct start refusal to its command Failure. Order uses the
     * typed refusal to decide whether to try another captured producer.
     */
    [[nodiscard]] serakki::error::Failure failure(StartRefusal refusal);

} // namespace serakki::production
