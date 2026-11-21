#pragma once

#include "board-location/schema/location.hpp"
#include "location/schema/coordinate.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

namespace neon {

bool is_valid_utf8(std::string_view s) noexcept;

// Zero-allocation bounded streaming SKB3 cursor. Any malformed read latches `failed_`
// and returns zero; callers check `complete()` or call `require_complete()`.
class Skb3Reader {
  public:
    explicit Skb3Reader(std::span<const std::uint8_t> bytes) noexcept
        : base_(bytes.data()), cur_(bytes.data()), end_(bytes.data() + bytes.size()) {}

    explicit Skb3Reader(std::string_view bytes) noexcept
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
    [[nodiscard]] double f64() noexcept;
    [[nodiscard]] std::string_view text() noexcept;
    [[nodiscard]] std::size_t count(std::size_t min_elem_bytes) noexcept;

    [[nodiscard]] std::uint64_t safe_int(bool positive = false) noexcept {
        const std::uint64_t v = varint();
        if (v > kMaxSafeInt || (positive && v == 0)) [[unlikely]] {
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

    void read_header(skb3::MessageKind expected_kind);
    void require_complete() const;

  private:
    const std::uint8_t *base_ = nullptr;
    const std::uint8_t *cur_ = nullptr;
    const std::uint8_t *end_ = nullptr;
    bool failed_ = false;
};

class Skb3Doc;

struct Skb3Node {
    skb3::ValueTag tag = skb3::ValueTag::null_v;
    std::uint32_t a = 0; // string offset or child begin index
    std::uint32_t b = 0; // string len or child count
    std::int64_t integer = 0;
};

struct Skb3Member {
    std::uint32_t key_off = 0;
    std::uint32_t key_len = 0;
    std::uint32_t val_node = 0;
};

class Skb3Val {
  public:
    Skb3Val() = default;
    Skb3Val(const Skb3Doc *doc, std::uint32_t node, std::string_view key = {}) noexcept
        : doc_(doc), node_(node), key_(key) {}

    [[nodiscard]] bool valid() const noexcept { return doc_ != nullptr; }
    [[nodiscard]] std::string_view key() const noexcept { return key_; }

    [[nodiscard]] skb3::ValueTag tag() const noexcept;
    [[nodiscard]] bool is_null() const noexcept { return tag() == skb3::ValueTag::null_v; }
    [[nodiscard]] bool is_bool() const noexcept {
        const auto t = tag();
        return t == skb3::ValueTag::true_v || t == skb3::ValueTag::false_v;
    }
    [[nodiscard]] bool is_integer() const noexcept { return tag() == skb3::ValueTag::integer_v; }
    [[nodiscard]] bool is_string() const noexcept { return tag() == skb3::ValueTag::string_v; }
    [[nodiscard]] bool is_array() const noexcept { return tag() == skb3::ValueTag::array_v; }
    [[nodiscard]] bool is_object() const noexcept { return tag() == skb3::ValueTag::object_v; }

    [[nodiscard]] bool as_bool() const;
    [[nodiscard]] std::int64_t as_integer() const;
    [[nodiscard]] std::string_view as_string() const;
    [[nodiscard]] std::uint32_t size() const noexcept;

    [[nodiscard]] std::optional<Skb3Val> find(std::string_view name) const noexcept;
    [[nodiscard]] bool contains(std::string_view name) const noexcept { return find(name).has_value(); }
    [[nodiscard]] Skb3Val at(std::string_view name) const;
    [[nodiscard]] bool flag(std::string_view name, bool fallback = false) const;

    [[nodiscard]] Skb3Val elem(std::uint32_t i) const noexcept;

    struct Iterator {
        const Skb3Doc *doc = nullptr;
        std::uint32_t begin = 0;
        std::uint32_t pos = 0;
        bool is_obj = false;

        Skb3Val operator*() const noexcept;
        Iterator &operator++() noexcept {
            ++pos;
            return *this;
        }
        friend bool operator==(Iterator a, Iterator b) noexcept { return a.pos == b.pos; }
    };

    [[nodiscard]] Iterator begin() const noexcept;
    [[nodiscard]] Iterator end() const noexcept;

  private:
    const Skb3Doc *doc_ = nullptr;
    std::uint32_t node_ = 0;
    std::string_view key_{};
};

/**
 * Holds the parsed SKB3 value while the authored Config is compiled.
 * Its keys and strings refer to the input bytes for the document's lifetime.
 */
class Skb3Doc {
  public:
    Skb3Doc() = default;

    void parse_value(Skb3Reader &r);
    void parse_standalone(std::string_view bytes);

    [[nodiscard]] Skb3Val root() const noexcept {
        return nodes_.empty() ? Skb3Val{} : Skb3Val{this, 0};
    }

  private:
    friend class Skb3Val;
    const char *raw_base_ = nullptr;
    std::vector<Skb3Node> nodes_;
    std::vector<std::uint32_t> array_items_;
    std::vector<Skb3Member> obj_members_;
};

} // namespace neon
