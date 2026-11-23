#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::item::instances {
struct Filter;
}

namespace serakki::item::instances::skb3 {

/*
 * Streams matching Items in Runtime order, including their live Interval
 * phase when scheduled. Reports missing requested identities separately
 * from Items excluded by the definition or Space filters.
 */
void write(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &world, const serakki::item::instances::Filter &filter);

}
