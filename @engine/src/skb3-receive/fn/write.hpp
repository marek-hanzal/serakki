#pragma once

namespace serakki::skb3 {
struct Writer;
}

namespace neon {
struct ReceiveResult;
}

namespace serakki::record {
class Records;
}

namespace serakki::skb3::receive {

/*
 * Appends the successful internal.applyReceive result. The interaction
 * identifies the matched rule and both participants. The command's Records
 * supply both Item snapshots from before the outcomes and one snapshot for
 * each survivor afterwards. Each after snapshot has its own presence flag,
 * so the host can tell which participant was removed.
 */
void write(Writer &writer, const neon::ReceiveResult &result, const serakki::record::Records &records);

}
