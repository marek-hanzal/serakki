#pragma once

#include "integer/constant/max_safe.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3/schema/reader.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <string_view>

namespace serakki::skb3::reader {

    /*
     * Primitive reads consume fields in wire order. A malformed field
     * latches failure and returns a neutral value. The enclosing layout
     * admits the result only after checking the cursor.
     */
    [[nodiscard]] inline std::uint8_t u8(Reader &input) noexcept {
        if (input.cursor == input.end) [[unlikely]] {
            fail(input);
            return 0;
        }
        return *input.cursor++;
    }

    [[nodiscard]] inline bool boolean(Reader &input) noexcept {
        const std::uint8_t value = u8(input);
        if (value > 1U) [[unlikely]] {
            fail(input);
            return false;
        }
        return value == 1U;
    }

    [[nodiscard]] std::uint64_t varint(Reader &input) noexcept;
    [[nodiscard]] std::int64_t zigzag(Reader &input) noexcept;
    [[nodiscard]] std::string_view text(Reader &input) noexcept;
    [[nodiscard]] std::size_t count(Reader &input, std::size_t min_element_bytes) noexcept;

    [[nodiscard]] inline std::uint64_t safe_int(Reader &input, bool positive = false) noexcept {
        const std::uint64_t value = varint(input);
        if (value > integer::kMaxSafe || (positive && value == 0)) [[unlikely]] {
            fail(input);
            return 0;
        }
        return value;
    }

    [[nodiscard]] inline serakki::uid::Uid uid(Reader &input) noexcept {
        const std::uint64_t value = varint(input);
        if (value == 0 || value > UINT32_MAX) [[unlikely]] {
            fail(input);
            return 0;
        }
        return static_cast<serakki::uid::Uid>(value);
    }

    [[nodiscard]] inline std::uint8_t flags(Reader &input, std::uint8_t mask) noexcept {
        const std::uint8_t value = u8(input);
        if ((value & ~mask) != 0) [[unlikely]] {
            fail(input);
            return 0;
        }
        return value;
    }

} // namespace serakki::skb3::reader
