#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::runtime {
class Runtime;
}
namespace serakki::item::state::skb3 {

/*
 * Writes the Item branch of state.inspect. It follows the selected
 * Item's Inventory tree, including Jobs and Spaces owned by members.
 * The branch tag distinguishes a missing Item from an admitted tree.
 */
void inspect(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity selected_item);

}
