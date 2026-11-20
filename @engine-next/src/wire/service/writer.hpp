#pragma once

#include <bit>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <span>
#include <string_view>

#include "wire/fn/hundredths.hpp"

namespace serakki::inline next {
    static_assert(std::endian::native == std::endian::little, "SKB3 is little endian on every host.");

    // Canonical SKB3 output: minimal LEB128 varints, zigzag signed integers, f64
    // without negative zero (a varint of zigzag hundredths shifted left once when
    // the value is a whole number of hundredths, else the varint 1 and the
    // little-endian bits) and length-prefixed UTF-8. One
    // synchronous producer owns the capacity; `bytes()` is borrowed until the
    // next write or clear.
    class Writer {
      public:
        void clear() noexcept {
            size_ = 0;
        }

        [[nodiscard]] std::span<const std::byte> bytes() const noexcept {
            return {data_.get(), size_};
        }

        void byte(std::uint8_t value) {
            *reserve(1) = std::byte{value};
        }

        void varint(std::uint64_t value) {
            auto *out = reserve(10);
            std::size_t length = 0;
            while (value >= 0x80) {
                out[length++] = std::byte{static_cast<std::uint8_t>(value | 0x80)};
                value >>= 7;
            }
            out[length++] = std::byte{static_cast<std::uint8_t>(value)};
            size_ -= 10 - length;
        }

        void zigzag(std::int64_t value) {
            varint((static_cast<std::uint64_t>(value) << 1) ^ static_cast<std::uint64_t>(value >> 63));
        }

        void f64(double value) {
            // Adding zero turns negative zero into positive zero and keeps every other value.
            value += 0.0;
            if (const auto units = hundredths(value)) {
                varint((static_cast<std::uint64_t>(*units) << 1 ^ static_cast<std::uint64_t>(*units >> 63)) << 1);
                return;
            }
            byte(1);
            const auto bits = std::bit_cast<std::uint64_t>(value);
            std::memcpy(reserve(8), &bits, 8);
        }

        // The engine writes only text it admitted or owns, which is valid UTF-8.
        void text(std::string_view value) {
            varint(value.size());
            if (!value.empty())
                std::memcpy(reserve(value.size()), value.data(), value.size());
        }

        void raw(std::span<const std::byte> value) {
            if (!value.empty())
                std::memcpy(reserve(value.size()), value.data(), value.size());
        }

      private:
        std::byte *reserve(std::size_t count) {
            if (capacity_ - size_ < count) [[unlikely]]
                grow(count);
            auto *position = data_.get() + size_;
            size_ += count;
            return position;
        }

        void grow(std::size_t count);

        std::unique_ptr<std::byte[]> data_;
        std::size_t size_ = 0, capacity_ = 0;
    };
} // namespace serakki::inline next
