#include "skb3-reader/fn/cursor.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-message/constant/magic.hpp"
#include "skb3/schema/reader.hpp"

#include <bit>
#include <cstdint>
#include <cstring>
#include <string>

namespace serakki {
    namespace skb3 {
        namespace message {
            enum class Kind : std::uint8_t;
        } // namespace message
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3::reader {
    namespace {

        [[noreturn]] void invalid(const char *reason) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, reason);
        }

    } // namespace

    void header(Reader &input, message::Kind expected_kind) {
        if (remaining(input) < 5) {
            invalid("Truncated SKB3 header.");
        }
        std::uint32_t magic = 0;
        std::memcpy(&magic, input.cursor, 4);
        if constexpr (std::endian::native == std::endian::big) {
            magic = std::byteswap(magic);
        }
        input.cursor += 4;
        if (magic != message::kMagic) {
            invalid("Invalid SKB3 magic.");
        }
        if (*input.cursor++ != static_cast<std::uint8_t>(expected_kind)) {
            invalid("Unexpected SKB3 message kind.");
        }
    }

    void require_complete(const Reader &input) {
        if (!complete(input)) {
            invalid("Malformed or trailing bytes in SKB3 message.");
        }
    }

} // namespace serakki::skb3::reader
