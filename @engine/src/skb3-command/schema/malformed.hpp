#pragma once

namespace serakki::skb3::command {

    /*
     * A command frame that could not be decoded. It escapes the transaction
     * as a transport failure before a normal command reply is written.
     */
    struct Malformed {};

} // namespace serakki::skb3::command
