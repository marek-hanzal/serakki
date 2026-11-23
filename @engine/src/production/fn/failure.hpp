#pragma once

namespace neon {
class Failure;
}

namespace serakki::production {

struct StartRefusal;

/*
 * Converts a direct start refusal to its command Failure. Order uses the
 * typed refusal to decide whether to try another captured producer.
 */
[[nodiscard]] neon::Failure failure(StartRefusal refusal);

}
