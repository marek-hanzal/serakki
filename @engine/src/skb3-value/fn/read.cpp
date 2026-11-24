#include "skb3-value/fn/read.hpp"

#include "skb3-tree/schema/node.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-value/schema/value.hpp"

#include <cstdint>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace serakki::skb3::value {
    Tag tag(const Value &value) noexcept {
        return value.tree->nodes[value.node_index].tag;
    }

    bool boolean(const Value &value) {
        const auto type = tag(value);
        if (type == Tag::true_v) {
            return true;
        }
        if (type == Tag::false_v) {
            return false;
        }
        throw std::invalid_argument("Expected boolean.");
    }

    std::int64_t integer(const Value &value) {
        if (!is_integer(value)) {
            throw std::invalid_argument("Expected integer.");
        }
        return value.tree->nodes[value.node_index].integer;
    }

    std::string_view text(const Value &value) {
        if (!is_string(value)) {
            throw std::invalid_argument("Expected string.");
        }
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree->input_begin + node.offset, node.length};
    }

    std::uint32_t size(const Value &value) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return node.tag == Tag::array_v ? node.length : 0;
    }

    Value element(const Value &value, std::uint32_t index) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree, value.tree->array_children[node.offset + index]};
    }

    Iterator begin(const Value &value) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree, node.offset, 0};
    }

    Iterator end(const Value &value) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree, node.offset, node.length};
    }

    Value operator*(const Iterator &iterator) noexcept {
        return {iterator.tree, iterator.tree->array_children[iterator.first_slot + iterator.position]};
    }

} // namespace serakki::skb3::value
