#pragma once

namespace neon {
class Skb3Writer;
}

namespace serakki::item::record {
struct InteractionRecord;
}

namespace serakki::skb3::interaction {

/*
 * Appends the participants and rule of a settled interaction. The flags
 * identify Apply or Receive, a Move contact and the presence of a target
 * cell. The event stream precedes these fields with the item:interacted
 * tag. The internal.applyReceive result follows them with Item snapshots.
 */
void write(neon::Skb3Writer &writer, const serakki::item::record::InteractionRecord &record);

}
