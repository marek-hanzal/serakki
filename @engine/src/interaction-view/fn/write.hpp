#pragma once

namespace serakki::interaction::view {
struct View;
}

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::interaction::view::skb3 {

/*
 * Writes the publication's active interaction preview. A retired or moved
 * source takes the invalidation branch. Simple mode includes eligible
 * contact identities. Drop classification supplies the preview decision.
 */
void write(
    serakki::skb3::Writer &writer,
    const serakki::runtime::Runtime &world,
    const serakki::interaction::view::View &inter,
    bool simple_mode
);

}
