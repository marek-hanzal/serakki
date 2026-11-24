#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::skb3::command {

    struct Reply;

    /*
     * Writes one complete command reply. The sequence and cursor identify the
     * settlement before its outcome.
     */
    void write(Writer &writer, const Reply &reply);

} // namespace serakki::skb3::command
