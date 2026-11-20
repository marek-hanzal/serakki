#pragma once

#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>

namespace serakki::inline next {
    // Bounded SKB3 input at the trust boundary. Any malformed read latches
    // `failed()` and every later read returns zero, so a decoder checks once at
    // the end. Only canonical encodings are admitted: minimal varints, finite
    // f64 values without negative zero, valid UTF-8 and counts that fit the
    // remaining bytes.
    class Reader {
      public:
        explicit Reader(std::span<const std::byte> input) noexcept
            : cursor_(input.data()), end_(input.data() + input.size()) {
        }

        [[nodiscard]] bool failed() const noexcept {
            return failed_;
        }

        // Admitted only when nothing failed and every byte was consumed.
        [[nodiscard]] bool complete() const noexcept {
            return !failed_ && cursor_ == end_;
        }

        void fail() noexcept {
            failed_ = true;
            cursor_ = end_;
        }

        [[nodiscard]] std::uint8_t byte() noexcept;
        [[nodiscard]] std::uint64_t varint() noexcept;
        [[nodiscard]] std::int64_t zigzag() noexcept;
        [[nodiscard]] double f64() noexcept;
        [[nodiscard]] std::string_view text() noexcept;
        // A collection count whose elements need at least `minimum` bytes each.
        [[nodiscard]] std::size_t count(std::size_t minimum) noexcept;

      private:
        [[nodiscard]] std::size_t remaining() const noexcept {
            return static_cast<std::size_t>(end_ - cursor_);
        }

        const std::byte *cursor_, *end_;
        bool failed_ = false;
    };

    [[nodiscard]] bool valid_utf8(std::string_view text) noexcept;
} // namespace serakki::inline next
