#include "skb3/service/reader.hpp"

#include "error/failure.hpp"
#include "skb3-message/constant/magic.hpp"

#include <bit>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string_view>
#include <string>

namespace serakki {
namespace skb3 {
namespace message {
enum class Kind : std::uint8_t;
}  // namespace message
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3 {
namespace {

bool valid_utf8(std::string_view s) noexcept {
    const auto *p = reinterpret_cast<const unsigned char *>(s.data());
    const std::size_t n = s.size();
    std::size_t i = 0;
    while (i < n) {
        const unsigned char c = p[i];
        if (c < 0x80U) {
            ++i;
            continue;
        }
        if (c >= 0xC2U && c <= 0xDFU) {
            if (i + 1 >= n || (p[i + 1] & 0xC0U) != 0x80U) return false;
            i += 2;
        } else if (c == 0xE0U) {
            if (i + 2 >= n || p[i + 1] < 0xA0U || p[i + 1] > 0xBFU || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if ((c >= 0xE1U && c <= 0xECU) || (c >= 0xEEU && c <= 0xEFU)) {
            if (i + 2 >= n || (p[i + 1] & 0xC0U) != 0x80U || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if (c == 0xEDU) {
            if (i + 2 >= n || p[i + 1] < 0x80U || p[i + 1] > 0x9FU || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if (c == 0xF0U) {
            if (i + 3 >= n || p[i + 1] < 0x90U || p[i + 1] > 0xBFU || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else if (c >= 0xF1U && c <= 0xF3U) {
            if (i + 3 >= n || (p[i + 1] & 0xC0U) != 0x80U || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else if (c == 0xF4U) {
            if (i + 3 >= n || p[i + 1] < 0x80U || p[i + 1] > 0x8FU || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else {
            return false;
        }
    }
    return true;
}

[[noreturn]] void bad_msg(const char *reason = "Invalid SKB3 message.") {
    throw neon::Failure(neon::WireErrorCode::invalid_message, reason);
}

} // namespace

std::uint64_t Reader::varint() noexcept {
    std::uint64_t value = 0;
    for (unsigned shift = 0; shift < 64; shift += 7) {
        if (cur_ == end_) [[unlikely]]
            break;
        const std::uint8_t part = *cur_++;
        if (shift == 63 && part > 1U) [[unlikely]]
            break;
        value |= static_cast<std::uint64_t>(part & 0x7FU) << shift;
        if ((part & 0x80U) == 0) {
            if (part == 0 && shift != 0) [[unlikely]]
                break;
            return value;
        }
    }
    fail();
    return 0;
}

std::int64_t Reader::zigzag() noexcept {
    const std::uint64_t v = varint();
    return static_cast<std::int64_t>(v >> 1U) ^ -static_cast<std::int64_t>(v & 1U);
}

std::string_view Reader::text() noexcept {
    const std::uint64_t len = varint();
    if (len > remaining()) [[unlikely]] {
        fail();
        return {};
    }
    const std::string_view sv(reinterpret_cast<const char *>(cur_), static_cast<std::size_t>(len));
    cur_ += len;
    if (!valid_utf8(sv)) [[unlikely]] {
        fail();
        return {};
    }
    return sv;
}

std::size_t Reader::count(std::size_t min_elem_bytes) noexcept {
    const std::uint64_t v = varint();
    if (min_elem_bytes != 0 && v > remaining() / min_elem_bytes) [[unlikely]] {
        fail();
        return 0;
    }
    return static_cast<std::size_t>(v);
}

void Reader::read_header(message::Kind expected_kind) {
    if (remaining() < 5) bad_msg("Truncated SKB3 header.");
    std::uint32_t magic = 0;
    std::memcpy(&magic, cur_, 4);
    if constexpr (std::endian::native == std::endian::big) magic = std::byteswap(magic);
    cur_ += 4;
    if (magic != message::kMagic) bad_msg("Invalid SKB3 magic.");
    if (*cur_++ != static_cast<std::uint8_t>(expected_kind)) bad_msg("Unexpected SKB3 message kind.");
}

void Reader::require_complete() const {
    if (failed_ || cur_ != end_) bad_msg("Malformed or trailing bytes in SKB3 message.");
}

}
