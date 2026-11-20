#pragma once

#include <cstddef>
#include <string>
#include <string_view>

namespace serakki {
    [[nodiscard]] bool valid_wire_utf8(std::string_view text);

    // One synchronous producer owns byte capacity. The host copies borrowed views
    // into independent JS ownership before completing a response.
    class WireBytes {
      public:
        WireBytes() = default;
        WireBytes(const WireBytes &) = delete;
        WireBytes &operator=(const WireBytes &) = delete;
        void clear() noexcept;
        void raw(std::string_view bytes);
        void write_at(std::size_t offset, std::string_view bytes);

        [[nodiscard]] std::string_view view() const noexcept {
            return bytes_;
        }

        void release() noexcept;

      private:
        std::string bytes_;
    };
} // namespace serakki
