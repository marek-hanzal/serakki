#pragma once

#include "board-location/schema/location.hpp"
#include "location/schema/coordinate.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>

namespace serakki {
namespace skb3 {
namespace message {
enum class Kind : std::uint8_t;
}  // namespace message
}  // namespace skb3
}  // namespace serakki

namespace serakki::skb3 {

/*
 * Borrows one input frame and consumes its canonical primitives in order.
 * Malformed reads latch failure. The enclosing operation checks complete
 * consumption before applying changes to Session or Runtime.
 */
class Reader {
  public:
    explicit Reader(std::span<const std::uint8_t> bytes) noexcept
        : base_(bytes.data()), cur_(bytes.data()), end_(bytes.data() + bytes.size()) {}

    explicit Reader(std::string_view bytes) noexcept
        : base_(reinterpret_cast<const std::uint8_t *>(bytes.data())),
          cur_(base_),
          end_(base_ + bytes.size()) {}

    [[nodiscard]] bool failed() const noexcept { return failed_; }
    [[nodiscard]] bool complete() const noexcept { return !failed_ && cur_ == end_; }
    [[nodiscard]] std::size_t remaining() const noexcept { return static_cast<std::size_t>(end_ - cur_); }
    [[nodiscard]] std::size_t offset() const noexcept { return static_cast<std::size_t>(cur_ - base_); }
    [[nodiscard]] const std::uint8_t *base() const noexcept { return base_; }

    void fail() noexcept {
        failed_ = true;
        cur_ = end_;
    }

    [[nodiscard]] std::uint8_t u8() noexcept {
        if (cur_ == end_) [[unlikely]] {
            fail();
            return 0;
        }
        return *cur_++;
    }

    [[nodiscard]] bool read_bool() noexcept {
        const std::uint8_t v = u8();
        if (v > 1U) [[unlikely]] {
            fail();
            return false;
        }
        return v == 1U;
    }

    [[nodiscard]] std::uint64_t varint() noexcept;
    [[nodiscard]] std::int64_t zigzag() noexcept;
    [[nodiscard]] std::string_view text() noexcept;
    [[nodiscard]] std::size_t count(std::size_t min_elem_bytes) noexcept;

    [[nodiscard]] std::uint64_t safe_int(bool positive = false) noexcept {
        const std::uint64_t v = varint();
        if (v > neon::kMaxSafeInt || (positive && v == 0)) [[unlikely]] {
            fail();
            return 0;
        }
        return v;
    }

    [[nodiscard]] serakki::uid::Uid uid() noexcept {
        const std::uint64_t v = varint();
        if (v == 0 || v > UINT32_MAX) [[unlikely]] {
            fail();
            return 0;
        }
        return static_cast<serakki::uid::Uid>(v);
    }

    [[nodiscard]] std::uint8_t flags(std::uint8_t mask) noexcept {
        const std::uint8_t f = u8();
        if ((f & ~mask) != 0) [[unlikely]] {
            fail();
            return 0;
        }
        return f;
    }

    [[nodiscard]] serakki::board::location::Location read_loc() noexcept {
        const serakki::identity::Identity space = safe_int(true);
        const serakki::location::Coordinate x = safe_int(false);
        const serakki::location::Coordinate y = safe_int(false);
        return {{x, y}, space};
    }

    void read_header(message::Kind expected_kind);
    void require_complete() const;

  private:
    const std::uint8_t *base_ = nullptr;
    const std::uint8_t *cur_ = nullptr;
    const std::uint8_t *end_ = nullptr;
    bool failed_ = false;
};

}
