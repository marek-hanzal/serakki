#include "skb3-value/fn/read.hpp"

#include "skb3-tree/schema/member.hpp"
#include "skb3-tree/schema/node.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-value/schema/value.hpp"

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::skb3::value {
    namespace {

        Value child(const tree::Tree &tree, std::uint32_t slot, bool is_object) noexcept {
            if (!is_object) {
                return {&tree, tree.array_children[slot]};
            }
            const auto &member = tree.object_members[slot];
            return {&tree, member.value_index, {tree.input_begin + member.key_offset, member.key_length}};
        }

    } // namespace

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
        return (node.tag == Tag::array_v || node.tag == Tag::object_v) ? node.length : 0;
    }

    std::optional<Value> find(const Value &value, std::string_view name) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        if (node.tag != Tag::object_v) {
            return std::nullopt;
        }
        for (std::uint32_t index = node.offset + node.length; index-- > node.offset;) {
            const auto &member = value.tree->object_members[index];
            const std::string_view key(value.tree->input_begin + member.key_offset, member.key_length);
            if (key == name) {
                return Value{value.tree, member.value_index, key};
            }
        }
        return std::nullopt;
    }

    Value at(const Value &value, std::string_view name) {
        if (const auto field = find(value, name)) {
            return *field;
        }
        throw std::invalid_argument("Missing required field.");
    }

    bool flag(const Value &value, std::string_view name, bool fallback) {
        if (const auto field = find(value, name)) {
            return boolean(*field);
        }
        return fallback;
    }

    Value element(const Value &value, std::uint32_t index) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return child(*value.tree, node.offset + index, node.tag != Tag::array_v);
    }

    Iterator begin(const Value &value) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree, node.offset, 0, node.tag == Tag::object_v};
    }

    Iterator end(const Value &value) noexcept {
        const auto &node = value.tree->nodes[value.node_index];
        return {value.tree, node.offset, node.length, node.tag == Tag::object_v};
    }

    Value operator*(const Iterator &iterator) noexcept {
        return child(*iterator.tree, iterator.first_slot + iterator.position, iterator.is_object);
    }

} // namespace serakki::skb3::value
