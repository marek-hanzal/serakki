#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::condition {
struct Result;
}

namespace serakki::skb3::witness {

/*
 * Identifies the failed Condition and its exact rule in a blocked production
 * line. The hint flag says whether the host can display an explanation.
 * A nested rule can carry its parent rule set UID independently of that flag.
 */
void write(Writer &writer, const serakki::condition::Result &gate);

}
