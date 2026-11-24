#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::item::state {
    struct ItemState;
}

namespace serakki::item::state::skb3 {

    /*
     * Reads one Item snapshot. The mask preserves the distinction between
     * absent and empty lists. Counters and Interval phases are sorted by UID
     * for admission. Numeric Counter errors are recorded for the checkpoint
     * reader, which checks the structure of the full frame first.
     */
    ItemState read(serakki::skb3::Reader &reader, bool &invalid_numbers);

} // namespace serakki::item::state::skb3
