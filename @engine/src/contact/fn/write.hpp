#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::contact {
    struct Refusal;
}

namespace serakki::contact::skb3 {

    /*
     * Writes which rule and branch were refused. The witness identifies either
     * a participant that changed before execution or the Condition that blocked
     * the branch. The enclosing Failure supplies its own tag and code.
     */
    void write(serakki::skb3::Writer &writer, const Refusal &refusal);

} // namespace serakki::contact::skb3
