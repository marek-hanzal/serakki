#pragma once

#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-tree/fn/read.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-writer/fn/write.hpp"

#include <concepts>
#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>

namespace serakki {
    namespace skb3 {
        struct Writer;

        namespace tree {
            struct Tree;
        } // namespace tree
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3::fixture {

    /*
     * Admits a complete standalone value frame for a fixture. The parsed
     * strings and keys borrow bytes from the fixture's buffer.
     */
    inline void parse(tree::Tree &destination, std::span<const std::uint8_t> bytes) {
        auto input = reader::open(bytes);
        reader::header(input, message::Kind::value);
        tree::read(input, destination);
        reader::require_complete(input);
    }

    /*
     * C++ fixtures build tagged authored Config values before exercising
     * Construct. Gameplay replies use separate positional layouts.
     */
    inline void null(Writer &output) {
        writer::u8(output, static_cast<std::uint8_t>(value::Tag::null_v));
    }

    inline void boolean(Writer &output, bool value) {
        writer::u8(output, static_cast<std::uint8_t>(value ? value::Tag::true_v : value::Tag::false_v));
    }

    inline void integer(Writer &output, std::int64_t value) {
        writer::u8(output, static_cast<std::uint8_t>(value::Tag::integer_v));
        writer::zigzag(output, value);
    }

    inline void string(Writer &output, std::string_view value) {
        writer::u8(output, static_cast<std::uint8_t>(value::Tag::string_v));
        writer::text(output, value);
    }

    inline void array(Writer &output, std::size_t count) {
        writer::u8(output, static_cast<std::uint8_t>(value::Tag::array_v));
        writer::varint(output, count);
    }

    inline void object(Writer &output, std::size_t count) {
        writer::u8(output, static_cast<std::uint8_t>(value::Tag::object_v));
        writer::varint(output, count);
    }

    inline void field(Writer &output, std::string_view key, std::nullptr_t) {
        writer::text(output, key);
        null(output);
    }

    inline void field(Writer &output, std::string_view key, std::integral auto value) {
        writer::text(output, key);
        if constexpr (std::same_as<decltype(value), bool>) {
            boolean(output, value);
        } else {
            integer(output, static_cast<std::int64_t>(value));
        }
    }

    inline void field(Writer &output, std::string_view key, std::string_view value) {
        writer::text(output, key);
        string(output, value);
    }

    inline void field(Writer &output, std::string_view key, const char *value) {
        writer::text(output, key);
        string(output, value);
    }

} // namespace serakki::skb3::fixture
