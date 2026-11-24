#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::condition {
    struct Result;
}

namespace serakki::condition::skb3 {

    /*
     * Identifies the failed Condition and its exact rule in a blocked production
     * line. The hint flag says whether the host can display an explanation.
     * A nested rule can carry its parent rule set UID independently of that flag.
     */
    void write(serakki::skb3::Writer &writer, const serakki::condition::Result &gate);

} // namespace serakki::condition::skb3
