#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::config {
    struct Config;
}

namespace serakki::checkpoint {
    struct Checkpoint;
}

namespace serakki::checkpoint::skb3 {

    /*
     * Admits one complete saved checkpoint after the reader has reached its
     * body. The compiled Config resolves definitions and the identity cursor
     * bounds every issued identity restored into Session.
     */
    serakki::checkpoint::Checkpoint read(serakki::skb3::Reader &reader, const serakki::config::Config &config);

} // namespace serakki::checkpoint::skb3
