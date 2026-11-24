#pragma once

#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>

namespace serakki {
    namespace skb3 {
        namespace message {
            enum class Kind : std::uint8_t;
        } // namespace message
    } // namespace skb3
} // namespace serakki

namespace serakki::skb3::reader {

    /*
     * Starts a cursor over caller-owned input. A reader or view derived
     * from it can only be used while those bytes are alive.
     */
    [[nodiscard]] inline Reader open(std::span<const std::uint8_t> bytes) noexcept {
        return {bytes.data(), bytes.data(), bytes.data() + bytes.size()};
    }

    [[nodiscard]] inline Reader open(std::string_view bytes) noexcept {
        return open(std::span{reinterpret_cast<const std::uint8_t *>(bytes.data()), bytes.size()});
    }

    [[nodiscard]] inline bool complete(const Reader &input) noexcept {
        return !input.failed && input.cursor == input.end;
    }

    [[nodiscard]] inline std::size_t remaining(const Reader &input) noexcept {
        return static_cast<std::size_t>(input.end - input.cursor);
    }

    /*
     * Retires the remaining bytes after a malformed field. Completion
     * still fails even though subsequent reads are at the end.
     */
    inline void fail(Reader &input) noexcept {
        input.failed = true;
        input.cursor = input.end;
    }

    /*
     * Admits the frame magic and expected direction before payload decoding.
     */
    void header(Reader &input, message::Kind expected_kind);

    /*
     * Rejects malformed fields and any unconsumed input at the payload boundary.
     */
    void require_complete(const Reader &input);

} // namespace serakki::skb3::reader
