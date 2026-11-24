#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::receive {
    struct Result;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::receive::skb3 {

    /*
     * Appends the successful internal.applyReceive result. The interaction
     * identifies the matched rule and both participants. The command's Records
     * supply both Item snapshots from before the outcomes and one snapshot for
     * each survivor afterwards. Each after snapshot has its own presence flag,
     * so the host can tell which participant was removed.
     */
    void write(
        serakki::skb3::Writer &writer,
        const serakki::receive::Result &result,
        const serakki::record::Records &records
    );

} // namespace serakki::receive::skb3
