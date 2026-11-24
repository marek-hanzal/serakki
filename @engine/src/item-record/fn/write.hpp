#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::item::record {
    struct InteractionRecord;
}

namespace serakki::item::record::skb3 {

    /*
     * Appends the participants and rule of a settled interaction. The flags
     * identify Apply or Receive, a Move contact and the presence of a target
     * cell. The event stream precedes these fields with the item:interacted
     * tag. The internal.applyReceive result follows them with Item snapshots.
     */
    void write(serakki::skb3::Writer &writer, const serakki::item::record::InteractionRecord &record);

} // namespace serakki::item::record::skb3
