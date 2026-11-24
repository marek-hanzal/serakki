#pragma once

namespace serakki::error {
struct Failure;
}

namespace neon {
struct OutcomeRefusal;
}

namespace serakki::outcome {

/*
 * Converts an Outcome refusal into the command failure sent to the host.
 * The selected interaction side and Condition witness survive the mapping.
 */
[[nodiscard]] serakki::error::Failure failure(const neon::OutcomeRefusal &refusal);

}
