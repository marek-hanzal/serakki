#pragma once

#include "error/failure.hpp"
#include "protocol/skb2.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string_view>
#include <vector>

namespace neon {

bool is_valid_utf8(std::string_view s) noexcept;

class Skb2Doc;

struct Skb2Node {
    skb2::ValueTag tag = skb2::ValueTag::null_v;
    std::uint32_t a = 0; // string offset or child begin index
    std::uint32_t b = 0; // string len or child count
    double num = 0.0;
};

struct Skb2Member {
    std::uint32_t key_off = 0;
    std::uint32_t key_len = 0;
    std::uint32_t val_node = 0;
};

class Skb2Val {
  public:
    Skb2Val() = default;
    Skb2Val(const Skb2Doc *doc, std::uint32_t node, std::string_view key = {}) noexcept
        : doc_(doc), node_(node), key_(key) {}

    [[nodiscard]] bool valid() const noexcept { return doc_ != nullptr; }
    [[nodiscard]] std::string_view key() const noexcept { return key_; }

    [[nodiscard]] skb2::ValueTag tag() const noexcept;
    [[nodiscard]] bool is_null() const noexcept { return tag() == skb2::ValueTag::null_v; }
    [[nodiscard]] bool is_bool() const noexcept {
        const auto t = tag();
        return t == skb2::ValueTag::true_v || t == skb2::ValueTag::false_v;
    }
    [[nodiscard]] bool is_number() const noexcept { return tag() == skb2::ValueTag::number_v; }
    [[nodiscard]] bool is_string() const noexcept { return tag() == skb2::ValueTag::string_v; }
    [[nodiscard]] bool is_array() const noexcept { return tag() == skb2::ValueTag::array_v; }
    [[nodiscard]] bool is_object() const noexcept { return tag() == skb2::ValueTag::object_v; }

    [[nodiscard]] bool as_bool() const;
    [[nodiscard]] double as_number() const;
    [[nodiscard]] std::string_view as_string() const;
    [[nodiscard]] std::uint32_t size() const noexcept;

    [[nodiscard]] std::optional<Skb2Val> find(std::string_view name) const noexcept;
    [[nodiscard]] bool contains(std::string_view name) const noexcept { return find(name).has_value(); }
    [[nodiscard]] Skb2Val at(std::string_view name) const;
    [[nodiscard]] bool flag(std::string_view name, bool fallback = false) const;

    // Indexed access for arrays or objects.
    [[nodiscard]] Skb2Val elem(std::uint32_t i) const noexcept;

    struct Iterator {
        const Skb2Doc *doc = nullptr;
        std::uint32_t begin = 0;
        std::uint32_t pos = 0;
        bool is_obj = false;

        Skb2Val operator*() const noexcept;
        Iterator &operator++() noexcept {
            ++pos;
            return *this;
        }
        friend bool operator==(Iterator a, Iterator b) noexcept { return a.pos == b.pos; }
    };

    [[nodiscard]] Iterator begin() const noexcept;
    [[nodiscard]] Iterator end() const noexcept;

  private:
    const Skb2Doc *doc_ = nullptr;
    std::uint32_t node_ = 0;
    std::string_view key_{};
};

// Flat arena-backed SKB2 message parser. Reusable across calls to avoid heap churn.
class Skb2Doc {
  public:
    Skb2Doc() = default;
    explicit Skb2Doc(std::string_view bytes) { parse(bytes); }

    void parse(std::string_view bytes);

    [[nodiscard]] Skb2Val root() const noexcept {
        return nodes_.empty() ? Skb2Val{} : Skb2Val{this, 0};
    }

  private:
    friend class Skb2Val;
    std::string_view raw_{};
    std::vector<Skb2Node> nodes_;
    std::vector<std::uint32_t> array_items_;
    std::vector<Skb2Member> obj_members_;
};

} // namespace neon
