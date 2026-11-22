#pragma once

namespace neon {
struct ReceiveCommand;
}

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::skb3::receive {

/*
 * Reads the exact source and target of internal.applyReceive. Their live
 * identities and revisions are checked together by Movement at settlement.
 */
neon::ReceiveCommand read(Reader &reader) noexcept;

}
