#pragma once

#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-value/schema/value.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string_view>

namespace serakki::skb3::value {

    /* Reads the tag of a valid view before a caller selects its payload. */
    [[nodiscard]] Tag tag(const Value &value) noexcept;

    [[nodiscard]] inline bool is_null(const Value &value) noexcept {
        return tag(value) == Tag::null_v;
    }

    [[nodiscard]] inline bool is_absent(const Value &value) noexcept {
        return tag(value) == Tag::absent_v;
    }

    /* A missing position is distinct from an explicitly authored null. */
    [[nodiscard]] inline std::optional<Value> optional(Value value) noexcept {
        return is_absent(value) ? std::nullopt : std::optional{value};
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

    /* Scalar readers reject a tag mismatch so the caller can reject the field. */
    [[nodiscard]] bool boolean(const Value &value);
    [[nodiscard]] std::int64_t integer(const Value &value);
    [[nodiscard]] std::string_view text(const Value &value);

    /* Returns the number of entries in an array. A scalar has no entries. */
    [[nodiscard]] std::uint32_t size(const Value &value) noexcept;

    [[nodiscard]] inline bool flag(Value value, bool fallback = false) {
        return is_absent(value) ? fallback : boolean(value);
    }

    /* Borrows the indexed entry of a collection after the caller checks its bounds. */
    [[nodiscard]] Value element(const Value &value, std::uint32_t index) noexcept;

    /* Unpacks the fixed fields of a record, after any fields owned by its caller. */
    template <std::size_t Count> [[nodiscard]] std::array<Value, Count> tuple(Value value, std::uint32_t prefix = 0) {
        if (!is_array(value) || size(value) != prefix + Count) {
            throw std::invalid_argument("Invalid positional Config record.");
        }
        std::array<Value, Count> entries{};
        for (std::uint32_t index = 0; index < Count; ++index) {
            entries[index] = element(value, prefix + index);
        }
        return entries;
    }

    /* Delimits the immediate entries of a parsed array for range-for. */
    [[nodiscard]] Iterator begin(const Value &value) noexcept;
    [[nodiscard]] Iterator end(const Value &value) noexcept;

    /* Borrows the current entry in the array. */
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
