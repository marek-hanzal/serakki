#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace neon {
struct ConditionResult;
}

namespace serakki::skb3::witness {

/*
 * Identifies the failed Condition and its exact rule in a blocked production
 * line. The hint flag says whether the host can display an explanation.
 * A nested rule can carry its parent rule set UID independently of that flag.
 */
void write(Writer &writer, const neon::ConditionResult &gate);

}
