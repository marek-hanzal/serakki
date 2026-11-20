#pragma once

#include "error/failure.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "protocol/skb2.hpp"

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

namespace neon {

class Skb2Writer {
  public:
    Skb2Writer() { buf_.reserve(4096); }

    void clear() noexcept { buf_.clear(); }
    void release() noexcept {
        buf_.clear();
        buf_.shrink_to_fit();
    }

    [[nodiscard]] std::span<const std::uint8_t> bytes() const noexcept { return buf_; }
    [[nodiscard]] std::size_t size() const noexcept { return buf_.size(); }

    void begin_value();
    void begin_command_reply(
        std::uint64_t sequence,
        Identity cursor,
        std::uint32_t event_count,
        bool has_core_ms
    );

    void u8(std::uint8_t v);
    void u32(std::uint32_t v);
    void f64(double v);
    void safe_int(std::uint64_t v);
    void raw_str(std::string_view s);
    void key(std::string_view s) { raw_str(s); }
    void num_key(std::uint64_t v);

    void null_val();
    void bool_val(bool v);
    void num_val(double v);
    void int_val(std::uint64_t v);
    void str_val(std::string_view s);
    void array(std::size_t count);
    void object(std::size_t count);
    [[nodiscard]] std::size_t open_array();
    void close_array(std::size_t count_offset, std::size_t count);

    void field(std::string_view k, std::nullptr_t) {
        key(k);
        null_val();
    }
    void field(std::string_view k, bool v) {
        key(k);
        bool_val(v);
    }
    void field(std::string_view k, std::uint64_t v) {
        key(k);
        int_val(v);
    }
    void field(std::string_view k, std::uint32_t v) {
        key(k);
        int_val(v);
    }
    void field(std::string_view k, std::uint8_t v) {
        key(k);
        int_val(v);
    }
    void field(std::string_view k, std::size_t v) {
        key(k);
        int_val(static_cast<std::uint64_t>(v));
    }
    void field(std::string_view k, double v) {
        key(k);
        num_val(v);
    }
    void field(std::string_view k, std::string_view v) {
        key(k);
        str_val(v);
    }
    void field(std::string_view k, const char *v) {
        key(k);
        str_val(v);
    }

    // Binary packed helpers (for CommandReply events).
    void bin_loc(BoardLoc loc);
    void bin_counter(CounterState c);

    // Value-encoded helpers.
    void val_loc(BoardLoc loc);
    void val_counter(CounterState c);
    void val_failure(const Failure &f);

  private:
    void append(const void *src, std::size_t n) {
        const std::size_t old = buf_.size();
        buf_.resize(old + n);
        if (n) std::memcpy(buf_.data() + old, src, n);
    }

    std::vector<std::uint8_t> buf_;
};

} // namespace neon
