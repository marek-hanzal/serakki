#pragma once

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::item::instances {
struct Filter;
}

namespace serakki::skb3::instances {

/*
 * Admits the complete instance filter. Structural failures take
 * precedence over an empty or oversized explicit filter list.
 */
serakki::item::instances::Filter read(Reader &reader);

}
