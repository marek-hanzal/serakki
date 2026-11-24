#pragma once

namespace serakki::error {
    struct Failure;
}

namespace serakki::outcome {

    struct Refusal;

    /*
     * Converts an Outcome refusal into the command failure sent to the host.
     * The selected interaction side and Condition witness survive the mapping.
     */
    [[nodiscard]] serakki::error::Failure failure(const Refusal &refusal);

} // namespace serakki::outcome
