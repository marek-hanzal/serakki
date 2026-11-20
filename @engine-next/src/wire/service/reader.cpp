#include "wire/service/reader.hpp"

#include <bit>
#include <cmath>
#include <cstring>

#include "wire/fn/hundredths.hpp"

namespace serakki::inline next {
    std::uint8_t Reader::byte() noexcept {
        if (cursor_ == end_) [[unlikely]] {
            fail();
            return 0;
        }
        return std::to_integer<std::uint8_t>(*cursor_++);
    }

    std::uint64_t Reader::varint() noexcept {
        std::uint64_t value = 0;
        for (unsigned shift = 0; shift < 64; shift += 7) {
            if (cursor_ == end_) [[unlikely]]
                break;
            const auto part = std::to_integer<std::uint8_t>(*cursor_++);
            // The tenth byte may carry only the top bit of a 64-bit value.
            if (shift == 63 && part > 1) [[unlikely]]
                break;
            value |= static_cast<std::uint64_t>(part & 0x7f) << shift;
            if ((part & 0x80) == 0) {
                // Minimal: a trailing zero group is only valid as the whole value 0.
                if (part == 0 && shift != 0) [[unlikely]]
                    break;
                return value;
            }
        }
        fail();
        return 0;
    }

    std::int64_t Reader::zigzag() noexcept {
        const auto value = varint();
        return static_cast<std::int64_t>(value >> 1) ^ -static_cast<std::int64_t>(value & 1);
    }

    double Reader::f64() noexcept {
        const auto tag = varint();
        if (tag % 2 == 0) {
            const auto zigzagged = tag >> 1;
            const auto units = static_cast<std::int64_t>(zigzagged >> 1) ^ -static_cast<std::int64_t>(zigzagged & 1);
            if (std::abs(static_cast<double>(units)) > hundredths_limit) [[unlikely]] {
                fail();
                return 0;
            }
            return static_cast<double>(units) / 100.0;
        }
        if (tag != 1 || remaining() < 8) [[unlikely]] {
            fail();
            return 0;
        }
        std::uint64_t bits;
        std::memcpy(&bits, cursor_, 8);
        cursor_ += 8;
        const auto value = std::bit_cast<double>(bits);
        // Canonical: a value of whole hundredths has only its short form.
        if (!std::isfinite(value) || bits == 0x8000000000000000ULL || hundredths(value)) [[unlikely]] {
            fail();
            return 0;
        }
        return value;
    }

    std::string_view Reader::text() noexcept {
        const auto length = varint();
        if (length > remaining()) [[unlikely]] {
            fail();
            return {};
        }
        const std::string_view value(reinterpret_cast<const char *>(cursor_), length);
        cursor_ += length;
        if (!valid_utf8(value)) [[unlikely]] {
            fail();
            return {};
        }
        return value;
    }

    std::size_t Reader::count(std::size_t minimum) noexcept {
        const auto value = varint();
        if (minimum != 0 && value > remaining() / minimum) [[unlikely]] {
            fail();
            return 0;
        }
        return static_cast<std::size_t>(value);
    }

    bool valid_utf8(std::string_view text) noexcept {
        const auto *bytes = reinterpret_cast<const unsigned char *>(text.data());
        const auto size = text.size();
        for (std::size_t index = 0; index < size;) {
            const auto first = bytes[index];
            if (first < 0x80) {
                ++index;
                continue;
            }
            const std::size_t width = first >= 0xc2 && first <= 0xdf   ? 2
                                      : first >= 0xe0 && first <= 0xef ? 3
                                      : first >= 0xf0 && first <= 0xf4 ? 4
                                                                       : 0;
            if (width == 0 || width > size - index)
                return false;
            const auto second = bytes[index + 1];
            const auto low = first == 0xe0 ? 0xa0 : first == 0xf0 ? 0x90 : 0x80;
            const auto high = first == 0xed ? 0x9f : first == 0xf4 ? 0x8f : 0xbf;
            if (second < low || second > high)
                return false;
            for (std::size_t offset = 2; offset < width; ++offset)
                if (bytes[index + offset] < 0x80 || bytes[index + offset] > 0xbf)
                    return false;
            index += width;
        }
        return true;
    }
} // namespace serakki::inline next
