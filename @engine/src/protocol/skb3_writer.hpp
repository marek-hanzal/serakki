#pragma once

#include "board-location/schema/location.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "kernel/counter.hpp"
#include "protocol/skb3.hpp"
#include "location/schema/location.hpp"

#include <concepts>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <string_view>

namespace neon {
class Failure;

// Compact canonical SKB3 byte writer. Owns reusable uninitialized backing capacity
// (`make_unique_for_overwrite`); `bytes()` borrows until next write, clear, or release.
class Skb3Writer {
  public:
    Skb3Writer() = default;

    void clear() noexcept { size_ = 0; }
    void release() noexcept {
        data_.reset();
        size_ = 0;
        capacity_ = 0;
    }

    void reserve_extra(std::size_t extra) {
        if (capacity_ - size_ < extra) [[unlikely]]
            grow(extra);
    }

    [[nodiscard]] std::span<const std::uint8_t> bytes() const noexcept { return {data_.get(), size_}; }
    [[nodiscard]] std::size_t size() const noexcept { return size_; }

    void begin(skb3::MessageKind kind) {
        size_ = 0;
        std::uint8_t *p = alloc(5);
        p[0] = 0x53U;
        p[1] = 0x4bU;
        p[2] = 0x42U;
        p[3] = 0x33U;
        p[4] = static_cast<std::uint8_t>(kind);
    }

    void u8(std::uint8_t v) { *alloc(1) = v; }
    void bool_val(bool v) { *alloc(1) = v ? 1U : 0U; }

    void varint(std::uint64_t v) {
        std::uint8_t *p = alloc(10);
        std::size_t n = 0;
        while (v >= 0x80U) {
            p[n++] = static_cast<std::uint8_t>(v | 0x80U);
            v >>= 7U;
        }
        p[n++] = static_cast<std::uint8_t>(v);
        size_ -= (10U - n);
    }

    void zigzag(std::int64_t v) {
        varint((static_cast<std::uint64_t>(v) << 1U) ^ static_cast<std::uint64_t>(v >> 63));
    }

    // Fast integer-only canonical f64 encoder for values already stored in exact hundredths (|units| <= 2^50).
    void hundredths_i64(std::int64_t units) {
        const std::uint64_t zz =
            (static_cast<std::uint64_t>(units) << 1U) ^ static_cast<std::uint64_t>(units >> 63);
        varint(zz << 1U);
    }

    void f64(double v);
    void text(std::string_view s);

    void opt_varint(std::optional<std::uint64_t> v) {
        bool_val(v.has_value());
        if (v) varint(*v);
    }

    void write_loc(serakki::board::location::Location location) {
        varint(location.space);
        varint(location.position.x);
        varint(location.position.y);
    }

    void write_counter(serakki::counter::state::CounterState c) {
        u8(c.bounds.mask);
        hundredths_i64(c.value.units);
        if (c.bounds.mask & CounterBounds::kHasMin) hundredths_i64(c.bounds.min_u);
        if (c.bounds.mask & CounterBounds::kHasMax) hundredths_i64(c.bounds.max_u);
    }

    void write_failure(const Failure &f);

    // Tagged `value` helpers (used for tests and standalone value serialization).
    void val_null() { u8(static_cast<std::uint8_t>(skb3::ValueTag::null_v)); }
    void val_bool(bool v) { u8(static_cast<std::uint8_t>(v ? skb3::ValueTag::true_v : skb3::ValueTag::false_v)); }
    void val_num(double v) {
        u8(static_cast<std::uint8_t>(skb3::ValueTag::number_v));
        f64(v);
    }
    void val_int(std::uint64_t v) { val_num(static_cast<double>(v)); }
    void val_str(std::string_view s) {
        u8(static_cast<std::uint8_t>(skb3::ValueTag::string_v));
        text(s);
    }
    void val_array(std::size_t count) {
        u8(static_cast<std::uint8_t>(skb3::ValueTag::array_v));
        varint(count);
    }
    void val_object(std::size_t count) {
        u8(static_cast<std::uint8_t>(skb3::ValueTag::object_v));
        varint(count);
    }
    void val_key(std::string_view k) { text(k); }
    void val_field(std::string_view k, std::nullptr_t) {
        text(k);
        val_null();
    }
    void val_field(std::string_view k, bool v) {
        text(k);
        val_bool(v);
    }
    void val_field(std::string_view k, std::unsigned_integral auto v) {
        text(k);
        val_int(static_cast<std::uint64_t>(v));
    }
    void val_field(std::string_view k, double v) {
        text(k);
        val_num(v);
    }
    void val_field(std::string_view k, std::string_view v) {
        text(k);
        val_str(v);
    }
    void val_field(std::string_view k, const char *v) {
        text(k);
        val_str(v);
    }

  private:
    std::uint8_t *alloc(std::size_t count) {
        if (capacity_ - size_ < count) [[unlikely]]
            grow(count);
        std::uint8_t *p = data_.get() + size_;
        size_ += count;
        return p;
    }

    void grow(std::size_t extra);

    std::unique_ptr<std::uint8_t[]> data_;
    std::size_t size_ = 0;
    std::size_t capacity_ = 0;
};

} // namespace neon
