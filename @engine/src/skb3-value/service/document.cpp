#include "skb3-value/service/document.hpp"

#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-value/schema/member.hpp"
#include "skb3-value/schema/node.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <limits>
#include <string_view>
#include <vector>
#include <string>

namespace serakki::skb3::value {
namespace {

[[noreturn]] void bad_msg(const char *message) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, message);
}

}

void Document::parse_standalone(std::string_view bytes) {
    auto reader = reader::open(bytes);
    reader::header(reader, message::Kind::value);
    parse_value(reader);
    reader::require_complete(reader);
}

void Document::parse_value(Reader &reader) {
    raw_base_ = reinterpret_cast<const char *>(reader.start);
    nodes_.clear();
    array_items_.clear();
    object_members_.clear();

    struct Frame {
        bool is_obj = false;
        std::uint32_t storage_pos = 0;
        std::uint32_t remaining = 0;
    };
    std::vector<Frame> stack;

    auto read_node = [&]() -> std::uint32_t {
        const auto idx = static_cast<std::uint32_t>(nodes_.size());
        nodes_.push_back({});
        const std::uint8_t tag = reader::u8(reader);
        if (reader.failed) bad_msg("Truncated SKB3 value tag.");
        auto &node = nodes_[idx];
        switch (static_cast<Tag>(tag)) {
        case Tag::null_v:
            node.tag = Tag::null_v;
            break;
        case Tag::false_v:
            node.tag = Tag::false_v;
            break;
        case Tag::true_v:
            node.tag = Tag::true_v;
            break;
        case Tag::integer_v: {
            constexpr auto max = static_cast<std::int64_t>(neon::kMaxSafeInt);
            node.tag = Tag::integer_v;
            node.integer = reader::zigzag(reader);
            if (reader.failed || node.integer < -max || node.integer > max) bad_msg("Invalid SKB3 integer.");
            break;
        }
        case Tag::string_v: {
            const std::string_view sv = reader::text(reader);
            if (reader.failed) bad_msg("Invalid SKB3 string.");
            node.tag = Tag::string_v;
            node.offset = static_cast<std::uint32_t>(sv.data() - raw_base_);
            node.length = static_cast<std::uint32_t>(sv.size());
            break;
        }
        case Tag::array_v: {
            const std::size_t cnt = reader::count(reader, 1);
            if (reader.failed || cnt > std::numeric_limits<std::uint32_t>::max()) bad_msg("Invalid SKB3 array count.");
            const auto cnt32 = static_cast<std::uint32_t>(cnt);
            node.tag = Tag::array_v;
            node.offset = static_cast<std::uint32_t>(array_items_.size());
            node.length = cnt32;
            array_items_.resize(array_items_.size() + cnt32, 0);
            if (cnt32 > 0) stack.push_back({false, node.offset, cnt32});
            break;
        }
        case Tag::object_v: {
            const std::size_t cnt = reader::count(reader, 2);
            if (reader.failed || cnt > std::numeric_limits<std::uint32_t>::max()) bad_msg("Invalid SKB3 object count.");
            const auto cnt32 = static_cast<std::uint32_t>(cnt);
            node.tag = Tag::object_v;
            node.offset = static_cast<std::uint32_t>(object_members_.size());
            node.length = cnt32;
            object_members_.resize(object_members_.size() + cnt32);
            if (cnt32 > 0) stack.push_back({true, node.offset, cnt32});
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
            const std::string_view key = reader::text(reader);
            if (reader.failed) bad_msg("Invalid SKB3 object key.");
            const auto k_off = static_cast<std::uint32_t>(key.data() - raw_base_);
            const auto k_len = static_cast<std::uint32_t>(key.size());
            const std::uint32_t child = read_node();
            object_members_[slot] = {k_off, k_len, child};
        } else {
            const std::uint32_t child = read_node();
            array_items_[slot] = child;
        }
    }
}

}
