#pragma once

namespace serakki::receive {
    struct Command;
}

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::receive::skb3 {

    /*
     * Reads the exact source and target of internal.applyReceive. Their live
     * identities and revisions are checked together by receive::execute.
     */
    serakki::receive::Command read(serakki::skb3::Reader &reader) noexcept;

} // namespace serakki::receive::skb3
