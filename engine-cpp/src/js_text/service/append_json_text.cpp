#include "js_text/service/append_json_text.hpp"

#include <cstdint>
#include <cstring>
#include <stdexcept>

namespace serakki {
namespace {
std::size_t sequence_size(std::string_view text, std::size_t offset) {
    const auto lead = static_cast<unsigned char>(text[offset]);
    std::size_t count = 0;
    std::uint32_t codepoint = 0, minimum = 0;
    if (lead >= 0xc2U && lead <= 0xdfU) {
        count = 2;
        codepoint = lead & 0x1fU;
        minimum = 0x80U;
    } else if (lead >= 0xe0U && lead <= 0xefU) {
        count = 3;
        codepoint = lead & 0x0fU;
        minimum = 0x800U;
    } else if (lead >= 0xf0U && lead <= 0xf4U) {
        count = 4;
        codepoint = lead & 0x07U;
        minimum = 0x10000U;
    } else
        throw std::invalid_argument("JSON text must contain valid UTF-8");
    if (count > text.size() - offset)
        throw std::invalid_argument("JSON text must contain valid UTF-8");
    for (std::size_t index = 1; index < count; ++index) {
        const auto byte = static_cast<unsigned char>(text[offset + index]);
        if ((byte & 0xc0U) != 0x80U)
            throw std::invalid_argument("JSON text must contain valid UTF-8");
        codepoint = (codepoint << 6U) | (byte & 0x3fU);
    }
    if (codepoint < minimum || codepoint > 0x10ffffU ||
        (codepoint >= 0xd800U && codepoint <= 0xdfffU))
        throw std::invalid_argument("JSON text must contain valid UTF-8");
    return count;
}
char short_escape(unsigned char value) noexcept {
    switch (value) {
    case '"':
        return '"';
    case '\\':
        return '\\';
    case '\b':
        return 'b';
    case '\f':
        return 'f';
    case '\n':
        return 'n';
    case '\r':
        return 'r';
    case '\t':
        return 't';
    default:
        return '\0';
    }
}
} // namespace

void append_json_text(std::pmr::string &output, std::string_view utf8) {
    auto encoded = utf8.size();
    const auto maximum = output.max_size();
    for (std::size_t offset = 0; offset < utf8.size();) {
        const auto byte = static_cast<unsigned char>(utf8[offset]);
        if (byte >= 0x80U) {
            offset += sequence_size(utf8, offset);
            continue;
        }
        const auto extra = short_escape(byte) != '\0' ? std::size_t{1}
                           : byte < 0x20U             ? std::size_t{5}
                                                      : std::size_t{0};
        if (extra > maximum || encoded > maximum - extra)
            throw std::length_error("JSON text capacity exhausted");
        encoded += extra;
        ++offset;
    }
    const auto start = output.size();
    if (start > maximum - 2 || encoded > maximum - start - 2)
        throw std::length_error("JSON text capacity exhausted");
    // basic_string::append handles aliased input. Keep that stable copy before
    // resizing or writing quotes; no borrowed pointer survives a reallocation.
    output.append(utf8);
    output.resize(start + encoded + 2);
    auto *bytes = output.data();
    if (encoded == utf8.size()) {
        if (!utf8.empty())
            std::memmove(bytes + start + 1, bytes + start, utf8.size());
        bytes[start] = '"';
        bytes[start + encoded + 1] = '"';
        return;
    }
    static constexpr std::string_view digits = "0123456789abcdef";
    auto read = start + utf8.size();
    auto write = start + encoded + 2;
    bytes[--write] = '"';
    while (read > start) {
        const auto byte = static_cast<unsigned char>(bytes[--read]);
        const auto escaped = short_escape(byte);
        if (escaped != '\0') {
            bytes[--write] = escaped;
            bytes[--write] = '\\';
        } else if (byte < 0x20U) {
            bytes[--write] = digits[byte & 15U];
            bytes[--write] = digits[byte >> 4U];
            bytes[--write] = '0';
            bytes[--write] = '0';
            bytes[--write] = 'u';
            bytes[--write] = '\\';
        } else
            bytes[--write] = static_cast<char>(byte);
    }
    bytes[start] = '"';
}
} // namespace serakki
