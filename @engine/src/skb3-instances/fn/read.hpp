#pragma once

namespace serakki::skb3 {
struct Reader;
}

namespace neon {
}
namespace serakki::studio::instances {
struct Filter;
}

namespace serakki::skb3::instances {

/*
 * Admits the complete instance filter. Structural failures take
 * precedence over an empty or oversized explicit filter list.
 */
serakki::studio::instances::Filter read(Reader &reader);

}
