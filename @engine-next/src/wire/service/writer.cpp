#include "wire/service/writer.hpp"

#include <algorithm>

namespace serakki::inline next {
    void Writer::grow(std::size_t count) {
        const auto capacity = std::max({capacity_ * 2, size_ + count, std::size_t{4096}});
        auto data = std::make_unique_for_overwrite<std::byte[]>(capacity);
        if (size_ != 0)
            std::memcpy(data.get(), data_.get(), size_);
        data_ = std::move(data);
        capacity_ = capacity;
    }
} // namespace serakki::inline next
