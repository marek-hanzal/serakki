#pragma once

#include "skb3-writer/fn/buffer.hpp"
#include "skb3/schema/writer.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string_view>

namespace serakki {
    namespace skb3 {
        namespace message {
            enum class Kind : std::uint8_t;
        } // namespace message
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3::writer {

    /*
     * Starts one reply in reusable storage. Its kind follows the fixed SKB3
     * magic, and the caller appends that message's positional body.
     */
    inline void begin(Writer &output, message::Kind kind) {
        output.size = 0;
        std::uint8_t *header = allocate(output, 5);
        header[0] = 0x53U;
        header[1] = 0x4bU;
        header[2] = 0x42U;
        header[3] = 0x33U;
        header[4] = static_cast<std::uint8_t>(kind);
    }

    inline void u8(Writer &output, std::uint8_t value) {
        *allocate(output, 1) = value;
    }

    inline void boolean(Writer &output, bool value) {
        *allocate(output, 1) = value ? 1U : 0U;
    }

    /*
     * Writes minimal unsigned LEB128. Reserve the maximum width once and
     * advance the logical reply size by the encoded width.
     */
    inline void varint(Writer &output, std::uint64_t value) {
        std::uint8_t *destination = allocate(output, 10);
        std::size_t length = 0;
        while (value >= 0x80U) {
            destination[length++] = static_cast<std::uint8_t>(value | 0x80U);
            value >>= 7U;
        }
        destination[length++] = static_cast<std::uint8_t>(value);
        output.size -= (10U - length);
    }

    inline void zigzag(Writer &output, std::int64_t value) {
        varint(output, (static_cast<std::uint64_t>(value) << 1U) ^ static_cast<std::uint64_t>(value >> 63));
    }

    void text(Writer &output, std::string_view value);

    inline void optional_varint(Writer &output, std::optional<std::uint64_t> value) {
        boolean(output, value.has_value());
        if (value) {
            varint(output, *value);
        }
    }

} // namespace serakki::skb3::writer
