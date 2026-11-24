#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::instances {
    struct Filter;
}

namespace serakki::item::instances::skb3 {

    /*
     * Streams matching Items in Session order, including their live Interval
     * phase when scheduled. Reports missing requested identities separately
     * from Items excluded by the definition or Space filters.
     */
    void write(
        serakki::skb3::Writer &writer,
        const serakki::session::Session &session,
        const serakki::item::instances::Filter &filter
    );

} // namespace serakki::item::instances::skb3
