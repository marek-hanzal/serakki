#pragma once

namespace neon {
class Failure;
struct OutcomeRefusal;
}

namespace serakki::outcome {

/*
 * Converts an Outcome refusal into the command failure sent to the host.
 * The selected interaction side and Condition witness survive the mapping.
 */
[[nodiscard]] neon::Failure failure(const neon::OutcomeRefusal &refusal);

}
