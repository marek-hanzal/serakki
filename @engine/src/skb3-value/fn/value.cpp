#include "skb3-value/schema/value.hpp"

#include "skb3-value/schema/member.hpp"
#include "skb3-value/schema/node.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-value/service/document.hpp"

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <string>
#include <vector>

namespace serakki::skb3::value {

Tag Value::tag() const noexcept {
    return doc_->nodes_[node_].tag;
}

bool Value::as_bool() const {
    const auto t = tag();
    if (t == Tag::true_v) return true;
    if (t == Tag::false_v) return false;
    throw std::invalid_argument("Expected boolean.");
}

std::int64_t Value::as_integer() const {
    if (!is_integer()) throw std::invalid_argument("Expected integer.");
    return doc_->nodes_[node_].integer;
}

std::string_view Value::as_string() const {
    if (tag() != Tag::string_v) throw std::invalid_argument("Expected string.");
    const auto &n = doc_->nodes_[node_];
    return std::string_view(doc_->raw_base_ + n.offset, n.length);
}

std::uint32_t Value::size() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return (n.tag == Tag::array_v || n.tag == Tag::object_v) ? n.length : 0;
}

std::optional<Value> Value::find(std::string_view name) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag != Tag::object_v) return std::nullopt;
    for (std::uint32_t i = n.offset + n.length; i-- > n.offset;) {
        const auto &m = doc_->object_members_[i];
        const std::string_view k(doc_->raw_base_ + m.key_offset, m.key_length);
        if (k == name) return Value{doc_, m.value_index, k};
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

Value Value::elem(std::uint32_t i) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag == Tag::array_v) return Value{doc_, doc_->array_items_[n.offset + i]};
    const auto &m = doc_->object_members_[n.offset + i];
    return Value{doc_, m.value_index, std::string_view(doc_->raw_base_ + m.key_offset, m.key_length)};
}

Value Value::Iterator::operator*() const noexcept {
    if (is_obj) {
        const auto &m = doc->object_members_[begin + pos];
        return Value{doc, m.value_index, std::string_view(doc->raw_base_ + m.key_offset, m.key_length)};
    }
    return Value{doc, doc->array_items_[begin + pos]};
}

Value::Iterator Value::begin() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return {doc_, n.offset, 0, n.tag == Tag::object_v};
}

Value::Iterator Value::end() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return {doc_, n.offset, n.length, n.tag == Tag::object_v};
}

}
