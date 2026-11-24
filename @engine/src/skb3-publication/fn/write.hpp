#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::skb3::publication {

    struct Reply;

    /*
     * Writes a complete publication.read response. Stamps and navigation
     * precede the requested views. Selected hints follow the views whose
     * observations govern delivery.
     */
    void write(Writer &writer, const Reply &reply);

} // namespace serakki::skb3::publication
