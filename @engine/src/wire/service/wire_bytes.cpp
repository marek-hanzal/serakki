#include "wire/service/wire_bytes.hpp"

#include <stdexcept>

namespace serakki {
    bool valid_wire_utf8(std::string_view text) {
        for (std::size_t index = 0; index < text.size();) {
            const auto first = static_cast<unsigned char>(text[index]);
            if (first < 0x80) {
                ++index;
                continue;
            }
            const std::size_t width = first >= 0xc2 && first <= 0xdf   ? 2
                                      : first >= 0xe0 && first <= 0xef ? 3
                                      : first >= 0xf0 && first <= 0xf4 ? 4
                                                                       : 0;
            if (width == 0 || width > text.size() - index)
                return false;
            for (std::size_t offset = 1; offset < width; ++offset) {
                const auto byte = static_cast<unsigned char>(text[index + offset]);
                if (byte < 0x80 || byte > 0xbf ||
                    (offset == 1 &&
                     ((first == 0xe0 && byte < 0xa0) || (first == 0xed && byte > 0x9f) ||
                      (first == 0xf0 && byte < 0x90) || (first == 0xf4 && byte > 0x8f))))
                    return false;
            }
            index += width;
        }
        return true;
    }

    void WireBytes::clear() noexcept {
        bytes_.clear();
        growths_ = 0;
    }

    void WireBytes::raw(std::string_view bytes) {
        const auto capacity = bytes_.capacity();
        bytes_.append(bytes);
        growths_ += static_cast<std::size_t>(bytes_.capacity() != capacity);
    }

    void WireBytes::write_at(std::size_t offset, std::string_view bytes) {
        if (offset > bytes_.size() || bytes.size() > bytes_.size() - offset)
            throw std::logic_error("SKB2 patch lies outside the owned response.");
        bytes_.replace(offset, bytes.size(), bytes.data(), bytes.size());
    }

    void WireBytes::complete() noexcept {
        completed_ = {bytes_.size(), bytes_.capacity(), growths_};
    }

    void WireBytes::release() noexcept {
        std::string{}.swap(bytes_);
        growths_ = 0;
        completed_ = {};
    }
} // namespace serakki
