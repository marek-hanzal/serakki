#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::job::state {
    struct JobState;
}

namespace serakki::job::state::skb3 {

    /*
     * Reads one paid Production run from a checkpoint. The State validator
     * resolves the owner and Recipe and admits the two work times together.
     */
    JobState read(serakki::skb3::Reader &reader);

} // namespace serakki::job::state::skb3
