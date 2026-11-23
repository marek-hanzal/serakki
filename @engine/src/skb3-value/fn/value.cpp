#include "skb3-value/schema/value.hpp"

#include "skb3-tree/schema/member.hpp"
#include "skb3-tree/schema/node.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/schema/tag.hpp"

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <string>
#include <vector>

namespace serakki::skb3::value {

Tag Value::tag() const noexcept {
    return tree_->nodes[node_index_].tag;
}

bool Value::as_bool() const {
    const auto t = tag();
    if (t == Tag::true_v) return true;
    if (t == Tag::false_v) return false;
    throw std::invalid_argument("Expected boolean.");
}

std::int64_t Value::as_integer() const {
    if (!is_integer()) throw std::invalid_argument("Expected integer.");
    return tree_->nodes[node_index_].integer;
}

std::string_view Value::as_string() const {
    if (tag() != Tag::string_v) throw std::invalid_argument("Expected string.");
    const auto &node = tree_->nodes[node_index_];
    return std::string_view(tree_->input_begin + node.offset, node.length);
}

std::uint32_t Value::size() const noexcept {
    const auto &node = tree_->nodes[node_index_];
    return (node.tag == Tag::array_v || node.tag == Tag::object_v) ? node.length : 0;
}

std::optional<Value> Value::find(std::string_view name) const noexcept {
    const auto &node = tree_->nodes[node_index_];
    if (node.tag != Tag::object_v) return std::nullopt;
    for (std::uint32_t index = node.offset + node.length; index-- > node.offset;) {
        const auto &member = tree_->object_members[index];
        const std::string_view key(tree_->input_begin + member.key_offset, member.key_length);
        if (key == name) return Value{tree_, member.value_index, key};
    }
    return std::nullopt;
}

Value Value::at(std::string_view name) const {
    if (auto f = find(name)) return *f;
    throw std::invalid_argument("Missing required field.");
}

bool Value::flag(std::string_view name, bool fallback) const {
    if (auto f = find(name)) return f->as_bool();
    return fallback;
}

Value Value::elem(std::uint32_t index) const noexcept {
    const auto &node = tree_->nodes[node_index_];
    if (node.tag == Tag::array_v) return Value{tree_, tree_->array_children[node.offset + index]};
    const auto &member = tree_->object_members[node.offset + index];
    return Value{tree_, member.value_index, std::string_view(tree_->input_begin + member.key_offset, member.key_length)};
}

Value Value::Iterator::operator*() const noexcept {
    if (is_object) {
        const auto &member = source->object_members[first_slot + position];
        return Value{source, member.value_index, std::string_view(source->input_begin + member.key_offset, member.key_length)};
    }
    return Value{source, source->array_children[first_slot + position]};
}

Value::Iterator Value::begin() const noexcept {
    const auto &node = tree_->nodes[node_index_];
    return {tree_, node.offset, 0, node.tag == Tag::object_v};
}

Value::Iterator Value::end() const noexcept {
    const auto &node = tree_->nodes[node_index_];
    return {tree_, node.offset, node.length, node.tag == Tag::object_v};
}

}
