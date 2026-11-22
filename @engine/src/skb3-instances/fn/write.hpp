#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace neon {
}
namespace serakki::studio::instances {
struct Filter;
}

namespace serakki::skb3::instances {

/*
 * Streams matching Items in Runtime order, including their live Interval
 * phase when scheduled. Appends requested identities absent from Runtime
 * so Studio can report them alongside the successful matches.
 */
void write(Writer &writer, const serakki::runtime::Runtime &world, const serakki::studio::instances::Filter &filter);

}
