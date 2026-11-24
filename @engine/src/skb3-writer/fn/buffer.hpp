#pragma once

#include "skb3/schema/writer.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>

namespace serakki::skb3::writer {

    /*
     * Ensures room for additional reply bytes. Existing bytes and the
     * logical end of the reply survive buffer growth.
     */
    void grow(Writer &output, std::size_t extra);

    /*
     * Appends space for a field. Its caller fills the returned bytes before
     * the buffer is exposed to a host or it grows again.
     */
    [[nodiscard]] inline std::uint8_t *allocate(Writer &output, std::size_t count) {
        if (output.capacity - output.size < count) [[unlikely]] {
            grow(output, count);
        }
        std::uint8_t *destination = output.buffer.get() + output.size;
        output.size += count;
        return destination;
    }

    /*
     * Borrows only the finished reply bytes through the host's next write
     * or release of the buffer.
     */
    [[nodiscard]] inline std::span<const std::uint8_t> bytes(const Writer &output) noexcept {
        return {output.buffer.get(), output.size};
    }

} // namespace serakki::skb3::writer
