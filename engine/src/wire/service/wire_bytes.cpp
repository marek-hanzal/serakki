#include "wire/service/wire_bytes.hpp"

namespace serakki {
void WireBytes::clear() noexcept {
    bytes_.clear();
    growths_ = 0;
}
void WireBytes::raw(std::string_view bytes) {
    const auto capacity = bytes_.capacity();
    bytes_.append(bytes);
    growths_ += static_cast<std::size_t>(bytes_.capacity() != capacity);
}
void WireBytes::complete() noexcept { completed_ = {bytes_.size(), bytes_.capacity(), growths_}; }
void WireBytes::release() noexcept {
    std::string{}.swap(bytes_);
    growths_ = 0;
    completed_ = {};
}
} // namespace serakki
