#pragma once

#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-tree/fn/read.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-writer/fn/write.hpp"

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
     * Parses only the positional Config portion of a Construct fixture.
     * Text values borrow bytes from the fixture buffer.
     */
    inline void parse(tree::Tree &destination, std::span<const std::uint8_t> bytes) {
        auto input = reader::open(bytes);
        reader::header(input, message::Kind::construct);
        tree::read(input, destination);
        reader::require_complete(input);
    }

    /*
     * Writes scalar and array positions shared by Construct fixtures.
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

    inline void absent(Writer &output, std::size_t count = 1) {
        for (std::size_t position = 0; position < count; ++position) {
            writer::u8(output, static_cast<std::uint8_t>(value::Tag::absent_v));
        }
    }

} // namespace serakki::skb3::fixture
