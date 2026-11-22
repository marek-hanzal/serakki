#include "skb3/service/writer.hpp"

#include <cstring>
#include <new>
#include <utility>

namespace serakki::skb3 {

void Writer::grow(std::size_t extra) {
    std::size_t next = capacity_ == 0 ? 4096U : capacity_;
    while (next - size_ < extra) {
        if (next > (static_cast<std::size_t>(-1) >> 1U)) throw std::bad_alloc();
        next <<= 1U;
    }
    auto buf = std::make_unique_for_overwrite<std::uint8_t[]>(next);
    if (size_ > 0) std::memcpy(buf.get(), data_.get(), size_);
    data_ = std::move(buf);
    capacity_ = next;
}

void Writer::text(std::string_view s) {
    varint(s.size());
    if (!s.empty()) std::memcpy(alloc(s.size()), s.data(), s.size());
}

} // namespace serakki::skb3
