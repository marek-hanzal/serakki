#pragma once

#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-value/schema/value.hpp"

#include <cstdint>
#include <optional>
#include <string_view>

namespace serakki::skb3::value {

    /* Reads the tag of a valid view before a caller selects its payload. */
    [[nodiscard]] Tag tag(const Value &value) noexcept;

    [[nodiscard]] inline bool is_null(const Value &value) noexcept {
        return tag(value) == Tag::null_v;
    }

    [[nodiscard]] inline bool is_integer(const Value &value) noexcept {
        return tag(value) == Tag::integer_v;
    }

    [[nodiscard]] inline bool is_string(const Value &value) noexcept {
        return tag(value) == Tag::string_v;
    }

    [[nodiscard]] inline bool is_array(const Value &value) noexcept {
        return tag(value) == Tag::array_v;
    }

    [[nodiscard]] inline bool is_object(const Value &value) noexcept {
        return tag(value) == Tag::object_v;
    }

    /* Scalar readers reject a tag mismatch so the caller can reject the field. */
    [[nodiscard]] bool boolean(const Value &value);
    [[nodiscard]] std::int64_t integer(const Value &value);
    [[nodiscard]] std::string_view text(const Value &value);

    /* Returns an array or object's entry count. A scalar has no entries. */
    [[nodiscard]] std::uint32_t size(const Value &value) noexcept;

    /* Finds the last authored member with this key, when present. */
    [[nodiscard]] std::optional<Value> find(const Value &value, std::string_view name) noexcept;

    /* Reads a required field and rejects the input if the field is absent. */
    [[nodiscard]] Value at(const Value &value, std::string_view name);

    /* Reads an optional boolean. Its field contract supplies the default. */
    [[nodiscard]] bool flag(const Value &value, std::string_view name, bool fallback = false);

    /* Borrows the indexed entry of a collection after the caller checks its bounds. */
    [[nodiscard]] Value element(const Value &value, std::uint32_t index) noexcept;

    /* Delimits the immediate entries of a parsed array or object for range-for. */
    [[nodiscard]] Iterator begin(const Value &value) noexcept;
    [[nodiscard]] Iterator end(const Value &value) noexcept;

    /* Reads the current entry with its original key if it is an object member. */
    [[nodiscard]] Value operator*(const Iterator &iterator) noexcept;

    /* Advances within the same collection without reading the next entry. */
    inline Iterator &operator++(Iterator &iterator) noexcept {
        ++iterator.position;
        return iterator;
    }

    /* Iterators from the same collection meet at the same relative position. */
    [[nodiscard]] inline bool operator==(const Iterator &left, const Iterator &right) noexcept {
        return left.position == right.position;
    }

} // namespace serakki::skb3::value
