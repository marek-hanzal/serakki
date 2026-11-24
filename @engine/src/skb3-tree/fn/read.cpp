#include "skb3-tree/fn/read.hpp"

#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "integer/constant/max_safe.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-tree/schema/node.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/schema/tag.hpp"
#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <limits>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::skb3::tree {

    using serakki::skb3::value::Tag;

    namespace {

        [[noreturn]] void invalid_value(const char *message) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, message);
        }

    } // namespace

    void read(Reader &input, Tree &tree) {
        tree.input_begin = reinterpret_cast<const char *>(input.start);
        tree.nodes.clear();
        tree.array_children.clear();

        /* One pending container on the iterative traversal stack. */
        struct Frame {
            std::uint32_t next_slot = 0;
            std::uint32_t remaining_children = 0;
        };

        std::vector<Frame> stack;

        auto read_node = [&]() -> std::uint32_t {
            const auto index = static_cast<std::uint32_t>(tree.nodes.size());
            tree.nodes.push_back({});
            const std::uint8_t tag = reader::u8(input);
            if (input.failed) {
                invalid_value("Truncated SKB3 value tag.");
            }
            auto &node = tree.nodes[index];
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
            case Tag::absent_v:
                node.tag = Tag::absent_v;
                break;
            case Tag::integer_v: {
                constexpr auto max_integer = static_cast<std::int64_t>(integer::kMaxSafe);
                node.tag = Tag::integer_v;
                node.integer = reader::zigzag(input);
                if (input.failed || node.integer < -max_integer || node.integer > max_integer) {
                    invalid_value("Invalid SKB3 integer.");
                }
                break;
            }
            case Tag::string_v: {
                const std::string_view text = reader::text(input);
                if (input.failed) {
                    invalid_value("Invalid SKB3 string.");
                }
                node.tag = Tag::string_v;
                node.offset = static_cast<std::uint32_t>(text.data() - tree.input_begin);
                node.length = static_cast<std::uint32_t>(text.size());
                break;
            }
            case Tag::array_v: {
                const std::size_t count = reader::count(input, 1);
                if (input.failed || count > std::numeric_limits<std::uint32_t>::max()) {
                    invalid_value("Invalid SKB3 array count.");
                }
                const auto child_count = static_cast<std::uint32_t>(count);
                node.tag = Tag::array_v;
                node.offset = static_cast<std::uint32_t>(tree.array_children.size());
                node.length = child_count;
                tree.array_children.resize(tree.array_children.size() + child_count, 0);
                if (child_count > 0) {
                    stack.push_back({node.offset, child_count});
                }
                break;
            }
            default:
                invalid_value("Unknown SKB3 value tag.");
            }
            return index;
        };

        (void)read_node();
        while (!stack.empty()) {
            auto &frame = stack.back();
            if (frame.remaining_children == 0) {
                stack.pop_back();
                continue;
            }
            const std::uint32_t slot = frame.next_slot++;
            --frame.remaining_children;
            const std::uint32_t child = read_node();
            tree.array_children[slot] = child;
        }
    }

} // namespace serakki::skb3::tree
