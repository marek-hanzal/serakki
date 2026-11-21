// long-file: 333 lines; cohesive SKB3 streaming cursor, canonical varint/f64/UTF-8 decoding, and iterative Skb3Doc parser.
#include "protocol/skb3_reader.hpp"

#include "error/failure.hpp"

#include <bit>
#include <cmath>
#include <cstring>
#include <limits>
#include <stdexcept>
#include <string>
#include <cstdlib>

namespace neon {

bool is_valid_utf8(std::string_view s) noexcept {
    const auto *p = reinterpret_cast<const unsigned char *>(s.data());
    const std::size_t n = s.size();
    std::size_t i = 0;
    while (i < n) {
        const unsigned char c = p[i];
        if (c < 0x80U) {
            ++i;
            continue;
        }
        if (c >= 0xC2U && c <= 0xDFU) {
            if (i + 1 >= n || (p[i + 1] & 0xC0U) != 0x80U) return false;
            i += 2;
        } else if (c == 0xE0U) {
            if (i + 2 >= n || p[i + 1] < 0xA0U || p[i + 1] > 0xBFU || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if ((c >= 0xE1U && c <= 0xECU) || (c >= 0xEEU && c <= 0xEFU)) {
            if (i + 2 >= n || (p[i + 1] & 0xC0U) != 0x80U || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if (c == 0xEDU) {
            if (i + 2 >= n || p[i + 1] < 0x80U || p[i + 1] > 0x9FU || (p[i + 2] & 0xC0U) != 0x80U) return false;
            i += 3;
        } else if (c == 0xF0U) {
            if (i + 3 >= n || p[i + 1] < 0x90U || p[i + 1] > 0xBFU || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else if (c >= 0xF1U && c <= 0xF3U) {
            if (i + 3 >= n || (p[i + 1] & 0xC0U) != 0x80U || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else if (c == 0xF4U) {
            if (i + 3 >= n || p[i + 1] < 0x80U || p[i + 1] > 0x8FU || (p[i + 2] & 0xC0U) != 0x80U ||
                (p[i + 3] & 0xC0U) != 0x80U)
                return false;
            i += 4;
        } else {
            return false;
        }
    }
    return true;
}

namespace {

[[noreturn]] void bad_msg(const char *reason = "Invalid SKB3 message.") {
    throw Failure(WireErrorCode::invalid_message, reason);
}

} // namespace

std::uint64_t Skb3Reader::varint() noexcept {
    std::uint64_t value = 0;
    for (unsigned shift = 0; shift < 64; shift += 7) {
        if (cur_ == end_) [[unlikely]]
            break;
        const std::uint8_t part = *cur_++;
        if (shift == 63 && part > 1U) [[unlikely]]
            break;
        value |= static_cast<std::uint64_t>(part & 0x7FU) << shift;
        if ((part & 0x80U) == 0) {
            if (part == 0 && shift != 0) [[unlikely]]
                break;
            return value;
        }
    }
    fail();
    return 0;
}

std::int64_t Skb3Reader::zigzag() noexcept {
    const std::uint64_t v = varint();
    return static_cast<std::int64_t>(v >> 1U) ^ -static_cast<std::int64_t>(v & 1U);
}

double Skb3Reader::f64() noexcept {
    const std::uint64_t tag = varint();
    if ((tag & 1U) == 0) {
        const std::uint64_t zz = tag >> 1U;
        const auto units = static_cast<std::int64_t>(zz >> 1U) ^ -static_cast<std::int64_t>(zz & 1U);
        if (std::abs(static_cast<double>(units)) > skb3::kHundredthsLimit) [[unlikely]] {
            fail();
            return 0.0;
        }
        return static_cast<double>(units) / 100.0;
    }
    if (tag != 1U || remaining() < 8) [[unlikely]] {
        fail();
        return 0.0;
    }
    std::uint64_t bits = 0;
    std::memcpy(&bits, cur_, 8);
    cur_ += 8;
    if constexpr (std::endian::native == std::endian::big) bits = std::byteswap(bits);
    const double value = std::bit_cast<double>(bits);
    if (!std::isfinite(value) || bits == 0x8000000000000000ULL || skb3::hundredths(value).has_value()) [[unlikely]] {
        fail();
        return 0.0;
    }
    return value;
}

std::string_view Skb3Reader::text() noexcept {
    const std::uint64_t len = varint();
    if (len > remaining()) [[unlikely]] {
        fail();
        return {};
    }
    const std::string_view sv(reinterpret_cast<const char *>(cur_), static_cast<std::size_t>(len));
    cur_ += len;
    if (!is_valid_utf8(sv)) [[unlikely]] {
        fail();
        return {};
    }
    return sv;
}

std::size_t Skb3Reader::count(std::size_t min_elem_bytes) noexcept {
    const std::uint64_t v = varint();
    if (min_elem_bytes != 0 && v > remaining() / min_elem_bytes) [[unlikely]] {
        fail();
        return 0;
    }
    return static_cast<std::size_t>(v);
}

void Skb3Reader::read_header(skb3::MessageKind expected_kind) {
    if (remaining() < 5) bad_msg("Truncated SKB3 header.");
    std::uint32_t magic = 0;
    std::memcpy(&magic, cur_, 4);
    if constexpr (std::endian::native == std::endian::big) magic = std::byteswap(magic);
    cur_ += 4;
    if (magic != skb3::kMagic) bad_msg("Invalid SKB3 magic.");
    if (*cur_++ != static_cast<std::uint8_t>(expected_kind)) bad_msg("Unexpected SKB3 message kind.");
}

void Skb3Reader::require_complete() const {
    if (failed_ || cur_ != end_) bad_msg("Malformed or trailing bytes in SKB3 message.");
}

void Skb3Doc::parse_standalone(std::string_view bytes) {
    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::value);
    parse_value(r);
    r.require_complete();
}

void Skb3Doc::parse_value(Skb3Reader &r) {
    raw_base_ = reinterpret_cast<const char *>(r.base());
    nodes_.clear();
    array_items_.clear();
    obj_members_.clear();

    struct Frame {
        bool is_obj = false;
        std::uint32_t storage_pos = 0;
        std::uint32_t remaining = 0;
    };
    std::vector<Frame> stack;

    auto read_node = [&]() -> std::uint32_t {
        const auto idx = static_cast<std::uint32_t>(nodes_.size());
        nodes_.push_back({});
        const std::uint8_t tag = r.u8();
        if (r.failed()) bad_msg("Truncated SKB3 value tag.");
        auto &node = nodes_[idx];
        switch (static_cast<skb3::ValueTag>(tag)) {
        case skb3::ValueTag::null_v:
            node.tag = skb3::ValueTag::null_v;
            break;
        case skb3::ValueTag::false_v:
            node.tag = skb3::ValueTag::false_v;
            break;
        case skb3::ValueTag::true_v:
            node.tag = skb3::ValueTag::true_v;
            break;
        case skb3::ValueTag::integer_v: {
            constexpr auto max = static_cast<std::int64_t>(kMaxSafeInt);
            node.tag = skb3::ValueTag::integer_v;
            node.integer = r.zigzag();
            if (r.failed() || node.integer < -max || node.integer > max) bad_msg("Invalid SKB3 integer.");
            break;
        }
        case skb3::ValueTag::string_v: {
            const std::string_view sv = r.text();
            if (r.failed()) bad_msg("Invalid SKB3 string.");
            node.tag = skb3::ValueTag::string_v;
            node.a = static_cast<std::uint32_t>(sv.data() - raw_base_);
            node.b = static_cast<std::uint32_t>(sv.size());
            break;
        }
        case skb3::ValueTag::array_v: {
            const std::size_t cnt = r.count(1);
            if (r.failed() || cnt > std::numeric_limits<std::uint32_t>::max()) bad_msg("Invalid SKB3 array count.");
            const auto cnt32 = static_cast<std::uint32_t>(cnt);
            node.tag = skb3::ValueTag::array_v;
            node.a = static_cast<std::uint32_t>(array_items_.size());
            node.b = cnt32;
            array_items_.resize(array_items_.size() + cnt32, 0);
            if (cnt32 > 0) stack.push_back({false, node.a, cnt32});
            break;
        }
        case skb3::ValueTag::object_v: {
            const std::size_t cnt = r.count(2);
            if (r.failed() || cnt > std::numeric_limits<std::uint32_t>::max()) bad_msg("Invalid SKB3 object count.");
            const auto cnt32 = static_cast<std::uint32_t>(cnt);
            node.tag = skb3::ValueTag::object_v;
            node.a = static_cast<std::uint32_t>(obj_members_.size());
            node.b = cnt32;
            obj_members_.resize(obj_members_.size() + cnt32);
            if (cnt32 > 0) stack.push_back({true, node.a, cnt32});
            break;
        }
        default:
            bad_msg("Unknown SKB3 value tag.");
        }
        return idx;
    };

    (void)read_node();
    while (!stack.empty()) {
        auto &top = stack.back();
        if (top.remaining == 0) {
            stack.pop_back();
            continue;
        }
        const bool is_obj = top.is_obj;
        const std::uint32_t slot = top.storage_pos++;
        --top.remaining;
        if (is_obj) {
            const std::string_view key = r.text();
            if (r.failed()) bad_msg("Invalid SKB3 object key.");
            const auto k_off = static_cast<std::uint32_t>(key.data() - raw_base_);
            const auto k_len = static_cast<std::uint32_t>(key.size());
            const std::uint32_t child = read_node();
            obj_members_[slot] = {k_off, k_len, child};
        } else {
            const std::uint32_t child = read_node();
            array_items_[slot] = child;
        }
    }
}

skb3::ValueTag Skb3Val::tag() const noexcept {
    return doc_->nodes_[node_].tag;
}

bool Skb3Val::as_bool() const {
    const auto t = tag();
    if (t == skb3::ValueTag::true_v) return true;
    if (t == skb3::ValueTag::false_v) return false;
    throw std::invalid_argument("Expected boolean.");
}

std::int64_t Skb3Val::as_integer() const {
    if (!is_integer()) throw std::invalid_argument("Expected integer.");
    return doc_->nodes_[node_].integer;
}

std::string_view Skb3Val::as_string() const {
    if (tag() != skb3::ValueTag::string_v) throw std::invalid_argument("Expected string.");
    const auto &n = doc_->nodes_[node_];
    return std::string_view(doc_->raw_base_ + n.a, n.b);
}

std::uint32_t Skb3Val::size() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return (n.tag == skb3::ValueTag::array_v || n.tag == skb3::ValueTag::object_v) ? n.b : 0;
}

std::optional<Skb3Val> Skb3Val::find(std::string_view name) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag != skb3::ValueTag::object_v) return std::nullopt;
    for (std::uint32_t i = n.a + n.b; i-- > n.a;) {
        const auto &m = doc_->obj_members_[i];
        const std::string_view k(doc_->raw_base_ + m.key_off, m.key_len);
        if (k == name) return Skb3Val{doc_, m.val_node, k};
    }
    return std::nullopt;
}

Skb3Val Skb3Val::at(std::string_view name) const {
    if (auto f = find(name)) return *f;
    throw std::invalid_argument("Missing required field.");
}

bool Skb3Val::flag(std::string_view name, bool fallback) const {
    if (auto f = find(name)) return f->as_bool();
    return fallback;
}

Skb3Val Skb3Val::elem(std::uint32_t i) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag == skb3::ValueTag::array_v) return Skb3Val{doc_, doc_->array_items_[n.a + i]};
    const auto &m = doc_->obj_members_[n.a + i];
    return Skb3Val{doc_, m.val_node, std::string_view(doc_->raw_base_ + m.key_off, m.key_len)};
}

Skb3Val Skb3Val::Iterator::operator*() const noexcept {
    if (is_obj) {
        const auto &m = doc->obj_members_[begin + pos];
        return Skb3Val{doc, m.val_node, std::string_view(doc->raw_base_ + m.key_off, m.key_len)};
    }
    return Skb3Val{doc, doc->array_items_[begin + pos]};
}

Skb3Val::Iterator Skb3Val::begin() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return {doc_, n.a, 0, n.tag == skb3::ValueTag::object_v};
}

Skb3Val::Iterator Skb3Val::end() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return {doc_, n.a, n.b, n.tag == skb3::ValueTag::object_v};
}

} // namespace neon
