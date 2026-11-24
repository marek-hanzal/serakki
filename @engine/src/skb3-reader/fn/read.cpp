#include "skb3-reader/fn/read.hpp"

#include "skb3-reader/fn/cursor.hpp"
#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <string_view>

namespace serakki::skb3::reader {
    namespace {

        bool valid_utf8(std::string_view text) noexcept {
            const auto *bytes = reinterpret_cast<const unsigned char *>(text.data());
            const std::size_t length = text.size();
            std::size_t offset = 0;
            while (offset < length) {
                const unsigned char byte = bytes[offset];
                if (byte < 0x80U) {
                    ++offset;
                    continue;
                }
                if (byte >= 0xC2U && byte <= 0xDFU) {
                    if (offset + 1 >= length || (bytes[offset + 1] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 2;
                } else if (byte == 0xE0U) {
                    if (offset + 2 >= length || bytes[offset + 1] < 0xA0U || bytes[offset + 1] > 0xBFU ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 3;
                } else if ((byte >= 0xE1U && byte <= 0xECU) || (byte >= 0xEEU && byte <= 0xEFU)) {
                    if (offset + 2 >= length || (bytes[offset + 1] & 0xC0U) != 0x80U ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 3;
                } else if (byte == 0xEDU) {
                    if (offset + 2 >= length || bytes[offset + 1] < 0x80U || bytes[offset + 1] > 0x9FU ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 3;
                } else if (byte == 0xF0U) {
                    if (offset + 3 >= length || bytes[offset + 1] < 0x90U || bytes[offset + 1] > 0xBFU ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U || (bytes[offset + 3] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 4;
                } else if (byte >= 0xF1U && byte <= 0xF3U) {
                    if (offset + 3 >= length || (bytes[offset + 1] & 0xC0U) != 0x80U ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U || (bytes[offset + 3] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 4;
                } else if (byte == 0xF4U) {
                    if (offset + 3 >= length || bytes[offset + 1] < 0x80U || bytes[offset + 1] > 0x8FU ||
                        (bytes[offset + 2] & 0xC0U) != 0x80U || (bytes[offset + 3] & 0xC0U) != 0x80U) {
                        return false;
                    }
                    offset += 4;
                } else {
                    return false;
                }
            }
            return true;
        }

    } // namespace

    std::uint64_t varint(Reader &input) noexcept {
        std::uint64_t value = 0;
        for (unsigned shift = 0; shift < 64; shift += 7) {
            if (input.cursor == input.end) [[unlikely]] {
                break;
            }
            const std::uint8_t part = *input.cursor++;
            if (shift == 63 && part > 1U) [[unlikely]] {
                break;
            }
            value |= static_cast<std::uint64_t>(part & 0x7FU) << shift;
            if ((part & 0x80U) == 0) {
                if (part == 0 && shift != 0) [[unlikely]] {
                    break;
                }
                return value;
            }
        }
        fail(input);
        return 0;
    }

    std::int64_t zigzag(Reader &input) noexcept {
        const std::uint64_t value = varint(input);
        return static_cast<std::int64_t>(value >> 1U) ^ -static_cast<std::int64_t>(value & 1U);
    }

    std::string_view text(Reader &input) noexcept {
        const std::uint64_t length = varint(input);
        if (length > remaining(input)) [[unlikely]] {
            fail(input);
            return {};
        }
        const std::string_view view(reinterpret_cast<const char *>(input.cursor), static_cast<std::size_t>(length));
        input.cursor += length;
        if (!valid_utf8(view)) [[unlikely]] {
            fail(input);
            return {};
        }
        return view;
    }

    std::size_t count(Reader &input, std::size_t min_element_bytes) noexcept {
        const std::uint64_t value = varint(input);
        if (min_element_bytes != 0 && value > remaining(input) / min_element_bytes) [[unlikely]] {
            fail(input);
            return 0;
        }
        return static_cast<std::size_t>(value);
    }

} // namespace serakki::skb3::reader
