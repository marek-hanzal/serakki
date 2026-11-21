// long-file: 286 lines; iterative zero-copy arena-backed SKB2 parser with UTF-8 validation.
#include "protocol/skb2_reader.hpp"

#include "error/failure.hpp"

#include <bit>
#include <cmath>
#include <cstring>
#include <string>
#include <utility>

namespace neon {

bool is_valid_utf8(std::string_view s) noexcept {
    const auto *p = reinterpret_cast<const std::uint8_t *>(s.data());
    const std::size_t n = s.size();
    std::size_t i = 0;
    while (i < n) {
        const std::uint8_t c = p[i];
        if (c < 0x80) {
            ++i;
            continue;
        }
        if ((c & 0xE0) == 0xC0) {
            if (i + 1 >= n) return false;
            const std::uint8_t c1 = p[i + 1];
            if ((c1 & 0xC0) != 0x80 || c < 0xC2) return false;
            i += 2;
        } else if ((c & 0xF0) == 0xE0) {
            if (i + 2 >= n) return false;
            const std::uint8_t c1 = p[i + 1], c2 = p[i + 2];
            if ((c1 & 0xC0) != 0x80 || (c2 & 0xC0) != 0x80) return false;
            if (c == 0xE0 && c1 < 0xA0) return false; // overlong
            if (c == 0xED && c1 >= 0xA0) return false; // UTF-16 surrogate
            i += 3;
        } else if ((c & 0xF8) == 0xF0) {
            if (i + 3 >= n) return false;
            const std::uint8_t c1 = p[i + 1], c2 = p[i + 2], c3 = p[i + 3];
            if ((c1 & 0xC0) != 0x80 || (c2 & 0xC0) != 0x80 || (c3 & 0xC0) != 0x80) return false;
            if (c == 0xF0 && c1 < 0x90) return false;
            if (c > 0xF4 || (c == 0xF4 && c1 >= 0x90)) return false;
            i += 4;
        } else {
            return false;
        }
    }
    return true;
}

namespace {

[[noreturn]] void bad_msg(const char *reason = "Invalid SKB2 message.") {
    throw Failure(WireErrorCode::invalid_message, reason);
}

struct Cursor {
    const std::uint8_t *data;
    std::size_t size;
    std::size_t off = 0;

    std::uint8_t read_u8() {
        if (off >= size) bad_msg("Truncated SKB2 byte.");
        return data[off++];
    }

    std::uint32_t read_u32() {
        if (size - off < 4) bad_msg("Truncated SKB2 word.");
        std::uint32_t v = 0;
        std::memcpy(&v, data + off, 4);
        off += 4;
        if constexpr (std::endian::native == std::endian::big) v = std::byteswap(v);
        return v;
    }

    double read_f64() {
        if (size - off < 8) bad_msg("Truncated SKB2 number.");
        std::uint64_t bits = 0;
        std::memcpy(&bits, data + off, 8);
        off += 8;
        if constexpr (std::endian::native == std::endian::big) bits = std::byteswap(bits);
        const double v = std::bit_cast<double>(bits);
        if (!std::isfinite(v)) bad_msg("Nonfinite SKB2 number.");
        return v;
    }

    std::pair<std::uint32_t, std::uint32_t> read_str() {
        const std::uint32_t len = read_u32();
        if (len > size - off) bad_msg("Truncated SKB2 string.");
        const auto start = static_cast<std::uint32_t>(off);
        const std::string_view sv(reinterpret_cast<const char *>(data + off), len);
        if (!is_valid_utf8(sv)) bad_msg("Invalid SKB2 UTF-8 string.");
        off += len;
        return {start, len};
    }
};

struct Frame {
    std::uint32_t parent_node;
    std::uint32_t base_idx;
    std::uint32_t count;
    std::uint32_t next_child;
    bool is_obj;
};

} // namespace

void Skb2Doc::parse(std::string_view bytes) {
    raw_ = bytes;
    nodes_.clear();
    array_items_.clear();
    obj_members_.clear();

    if (bytes.size() < 6 || bytes.size() > 0xFFFFFFFFULL) bad_msg("SKB2 message size invalid.");
    Cursor c{reinterpret_cast<const std::uint8_t *>(bytes.data()), bytes.size(), 0};
    if (c.read_u32() != skb2::kMagic) bad_msg("Invalid SKB2 magic.");
    if (c.read_u8() != static_cast<std::uint8_t>(skb2::MessageKind::value))
        bad_msg("Unsupported SKB2 message kind.");

    std::vector<Frame> stack;
    stack.reserve(16);

    auto read_one = [&]() -> std::uint32_t {
        const std::uint8_t tag = c.read_u8();
        const auto idx = static_cast<std::uint32_t>(nodes_.size());
        Skb2Node node{};
        switch (static_cast<skb2::ValueTag>(tag)) {
        case skb2::ValueTag::null_v:
            node.tag = skb2::ValueTag::null_v;
            nodes_.push_back(node);
            return idx;
        case skb2::ValueTag::false_v:
            node.tag = skb2::ValueTag::false_v;
            nodes_.push_back(node);
            return idx;
        case skb2::ValueTag::true_v:
            node.tag = skb2::ValueTag::true_v;
            nodes_.push_back(node);
            return idx;
        case skb2::ValueTag::number_v:
            node.tag = skb2::ValueTag::number_v;
            node.num = c.read_f64();
            nodes_.push_back(node);
            return idx;
        case skb2::ValueTag::string_v: {
            node.tag = skb2::ValueTag::string_v;
            const auto [off, len] = c.read_str();
            node.a = off;
            node.b = len;
            nodes_.push_back(node);
            return idx;
        }
        case skb2::ValueTag::array_v: {
            const std::uint32_t count = c.read_u32();
            if (count > c.size - c.off) bad_msg("SKB2 array count exceeds input.");
            node.tag = skb2::ValueTag::array_v;
            node.a = static_cast<std::uint32_t>(array_items_.size());
            node.b = count;
            nodes_.push_back(node);
            if (count > 0) {
                array_items_.resize(array_items_.size() + count);
                stack.push_back(Frame{idx, node.a, count, 0, false});
            }
            return idx;
        }
        case skb2::ValueTag::object_v: {
            const std::uint32_t count = c.read_u32();
            if (count > (c.size - c.off) / 5) bad_msg("SKB2 object count exceeds input.");
            node.tag = skb2::ValueTag::object_v;
            node.a = static_cast<std::uint32_t>(obj_members_.size());
            node.b = count;
            nodes_.push_back(node);
            if (count > 0) {
                obj_members_.resize(obj_members_.size() + count);
                stack.push_back(Frame{idx, node.a, count, 0, true});
            }
            return idx;
        }
        default:
            bad_msg("Unknown SKB2 value tag.");
        }
    };

    (void)read_one();
    while (!stack.empty()) {
        auto &top = stack.back();
        if (top.next_child == top.count) {
            stack.pop_back();
            continue;
        }
        const std::uint32_t slot = top.base_idx + top.next_child;
        ++top.next_child;
        if (top.is_obj) {
            const auto [koff, klen] = c.read_str();
            const std::uint32_t vnode = read_one();
            obj_members_[slot] = Skb2Member{koff, klen, vnode};
        } else {
            const std::uint32_t vnode = read_one();
            array_items_[slot] = vnode;
        }
    }

    if (c.off != c.size) bad_msg("Trailing bytes in SKB2 message.");
}

skb2::ValueTag Skb2Val::tag() const noexcept {
    return doc_->nodes_[node_].tag;
}

bool Skb2Val::as_bool() const {
    const auto t = tag();
    if (t == skb2::ValueTag::true_v) return true;
    if (t == skb2::ValueTag::false_v) return false;
    throw Failure(WireErrorCode::invalid_message, "Expected boolean.");
}

double Skb2Val::as_number() const {
    if (!is_number()) throw Failure(WireErrorCode::invalid_message, "Expected number.");
    return doc_->nodes_[node_].num;
}

std::string_view Skb2Val::as_string() const {
    if (!is_string()) throw Failure(WireErrorCode::invalid_message, "Expected string.");
    const auto &n = doc_->nodes_[node_];
    return doc_->raw_.substr(n.a, n.b);
}

std::uint32_t Skb2Val::size() const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag == skb2::ValueTag::array_v || n.tag == skb2::ValueTag::object_v) return n.b;
    return 0;
}

std::optional<Skb2Val> Skb2Val::find(std::string_view name) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag != skb2::ValueTag::object_v) return {};
    const auto *m = doc_->obj_members_.data() + n.a;
    for (std::uint32_t i = 0; i < n.b; ++i) {
        if (m[i].key_len == name.size() &&
            std::memcmp(doc_->raw_.data() + m[i].key_off, name.data(), name.size()) == 0) {
            return Skb2Val{doc_, m[i].val_node, doc_->raw_.substr(m[i].key_off, m[i].key_len)};
        }
    }
    return {};
}

Skb2Val Skb2Val::at(std::string_view name) const {
    const auto found = find(name);
    if (!found) throw Failure(WireErrorCode::invalid_message, "Missing required object field.");
    return *found;
}

bool Skb2Val::flag(std::string_view name, bool fallback) const {
    const auto found = find(name);
    return found ? found->as_bool() : fallback;
}

Skb2Val Skb2Val::elem(std::uint32_t i) const noexcept {
    const auto &n = doc_->nodes_[node_];
    if (n.tag == skb2::ValueTag::array_v) {
        return Skb2Val{doc_, doc_->array_items_[n.a + i]};
    }
    const auto &m = doc_->obj_members_[n.a + i];
    return Skb2Val{doc_, m.val_node, doc_->raw_.substr(m.key_off, m.key_len)};
}

Skb2Val Skb2Val::Iterator::operator*() const noexcept {
    if (is_obj) {
        const auto &m = doc->obj_members_[begin + pos];
        return Skb2Val{doc, m.val_node, doc->raw_.substr(m.key_off, m.key_len)};
    }
    return Skb2Val{doc, doc->array_items_[begin + pos]};
}

Skb2Val::Iterator Skb2Val::begin() const noexcept {
    const auto &n = doc_->nodes_[node_];
    return Iterator{doc_, n.a, 0, n.tag == skb2::ValueTag::object_v};
}

Skb2Val::Iterator Skb2Val::end() const noexcept {
    const auto &n = doc_->nodes_[node_];
    const std::uint32_t cnt =
        (n.tag == skb2::ValueTag::array_v || n.tag == skb2::ValueTag::object_v) ? n.b : 0;
    return Iterator{doc_, n.a, cnt, n.tag == skb2::ValueTag::object_v};
}

} // namespace neon
