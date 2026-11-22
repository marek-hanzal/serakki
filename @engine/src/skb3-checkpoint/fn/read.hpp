#pragma once

namespace serakki::skb3 {
struct Reader;
}

namespace neon {
class Config;
}

namespace serakki::checkpoint {
struct Checkpoint;
}

namespace serakki::skb3::checkpoint {

/*
 * Admits one complete saved checkpoint after the reader has reached its
 * body. The compiled Config resolves definitions and the identity cursor
 * bounds every issued identity restored into Runtime.
 */
serakki::checkpoint::Checkpoint read(Reader &reader, const neon::Config &config);

}
