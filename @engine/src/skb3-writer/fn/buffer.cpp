#include "skb3-writer/fn/buffer.hpp"

#include "skb3/schema/writer.hpp"

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <new>
#include <utility>

namespace serakki::skb3::writer {

    void grow(Writer &output, std::size_t extra) {
        std::size_t next = output.capacity == 0 ? 4096U : output.capacity;
        while (next - output.size < extra) {
            if (next > (static_cast<std::size_t>(-1) >> 1U)) {
                throw std::bad_alloc();
            }
            next <<= 1U;
        }
        auto buffer = std::make_unique_for_overwrite<std::uint8_t[]>(next);
        if (output.size > 0) {
            std::memcpy(buffer.get(), output.buffer.get(), output.size);
        }
        output.buffer = std::move(buffer);
        output.capacity = next;
    }

} // namespace serakki::skb3::writer
