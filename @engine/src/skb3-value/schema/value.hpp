#pragma once

#include "skb3-value/schema/tag.hpp"

#include <cstdint>
#include <optional>
#include <string_view>

namespace serakki::skb3::value {

class Document;

/*
 * Borrowed view of one parsed value. Nested values and keys share the
 * source Document and must be consumed while it and its input are alive.
 */
class Value {
  public:
    Value() = default;
    Value(const Document *doc, std::uint32_t node, std::string_view key = {}) noexcept
        : doc_(doc), node_(node), key_(key) {}

    [[nodiscard]] bool valid() const noexcept { return doc_ != nullptr; }
    [[nodiscard]] std::string_view key() const noexcept { return key_; }

    [[nodiscard]] Tag tag() const noexcept;
    [[nodiscard]] bool is_null() const noexcept { return tag() == Tag::null_v; }
    [[nodiscard]] bool is_bool() const noexcept {
        const auto t = tag();
        return t == Tag::true_v || t == Tag::false_v;
    }
    [[nodiscard]] bool is_integer() const noexcept { return tag() == Tag::integer_v; }
    [[nodiscard]] bool is_string() const noexcept { return tag() == Tag::string_v; }
    [[nodiscard]] bool is_array() const noexcept { return tag() == Tag::array_v; }
    [[nodiscard]] bool is_object() const noexcept { return tag() == Tag::object_v; }

    [[nodiscard]] bool as_bool() const;
    [[nodiscard]] std::int64_t as_integer() const;
    [[nodiscard]] std::string_view as_string() const;
    [[nodiscard]] std::uint32_t size() const noexcept;

    [[nodiscard]] std::optional<Value> find(std::string_view name) const noexcept;
    [[nodiscard]] bool contains(std::string_view name) const noexcept { return find(name).has_value(); }
    [[nodiscard]] Value at(std::string_view name) const;
    [[nodiscard]] bool flag(std::string_view name, bool fallback = false) const;

    [[nodiscard]] Value elem(std::uint32_t i) const noexcept;

    struct Iterator {
        const Document *doc = nullptr;
        std::uint32_t begin = 0;
        std::uint32_t pos = 0;
        bool is_obj = false;

        Value operator*() const noexcept;
        Iterator &operator++() noexcept {
            ++pos;
            return *this;
        }
        friend bool operator==(Iterator a, Iterator b) noexcept { return a.pos == b.pos; }
    };

    [[nodiscard]] Iterator begin() const noexcept;
    [[nodiscard]] Iterator end() const noexcept;

  private:
    const Document *doc_ = nullptr;
    std::uint32_t node_ = 0;
    std::string_view key_{};
};

}
