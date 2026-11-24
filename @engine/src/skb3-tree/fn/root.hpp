#pragma once

#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/schema/value.hpp"

#include <vector>

namespace serakki::skb3::tree {

    /*
     * Borrows the root value after a successful read. An empty Tree yields
     * an invalid view. Moving the Tree or reading into it invalidates its views.
     */
    [[nodiscard]] inline value::Value root(const Tree &tree) noexcept {
        return tree.nodes.empty() ? value::Value{} : value::Value{&tree, 0};
    }

} // namespace serakki::skb3::tree
