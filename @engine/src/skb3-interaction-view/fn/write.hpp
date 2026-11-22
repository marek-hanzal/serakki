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
namespace neon {
class MovementService;
}

namespace serakki::skb3::interaction::view {

/*
 * Writes the publication's active interaction preview. A retired or moved
 * source takes the invalidation branch. Simple mode includes eligible
 * contact identities; the preview uses the same Movement rules as a drop.
 */
void write(
    Writer &writer,
    const serakki::runtime::Runtime &world,
    const serakki::interaction::view::View &inter,
    const neon::MovementService &movement,
    bool simple_mode
);

}
