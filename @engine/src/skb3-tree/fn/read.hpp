#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::skb3::tree {

    struct Tree;

    /*
     * Reuses the Tree's storage to read one tagged value. The cursor stops at
     * the next field so Construct can read preferences and initial state. Keep
     * the input bytes alive while using the Tree and any views into it.
     */
    void read(Reader &input, Tree &tree);

} // namespace serakki::skb3::tree
