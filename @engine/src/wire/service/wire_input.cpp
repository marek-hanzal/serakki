#include "wire/service/wire_input.hpp"
#include "wire/service/wire_bytes.hpp"

#include "game_error/error/failure.hpp"
#include <algorithm>
#include <bit>
#include <cassert>
#include <cmath>
#include <cstring>
#include <tuple>

namespace serakki {
    namespace {
        [[noreturn]] void malformed() {
            throw Failure(FailureCode::message, "Input must be a complete SKB2 generic value.");
        }

        template <typename UInt> UInt little_endian(std::string_view bytes) {
            UInt value = 0;
            assert(bytes.size() == sizeof(value));
            std::memcpy(&value, bytes.data(), bytes.size());
            if constexpr (std::endian::native == std::endian::big)
                value = std::byteswap(value);
            return value;
        }

        std::optional<std::uint32_t> array_index(std::string_view key) noexcept {
            if (key.empty() || key.size() > 10 || (key.size() != 1 && key.front() == '0'))
                return {};
            std::uint64_t index = 0;
            for (const auto character : key) {
                if (character < '0' || character > '9')
                    return {};
                index = index * 10 + static_cast<unsigned>(character - '0');
            }
            if (index >= UINT32_MAX)
                return {};
            return static_cast<std::uint32_t>(index);
        }

    } // namespace

    WireInput::WireInput(std::string_view bytes) : bytes_(bytes) {
        if (bytes.size() > UINT32_MAX)
            malformed();
        std::size_t position = 0;
        const auto take = [&](std::size_t length) {
            if (length > bytes.size() - position)
                malformed();
            const auto result = bytes.substr(position, length);
            position += length;
            return result;
        };
        const auto byte = [&] {
            return static_cast<std::uint8_t>(take(1).front());
        };
        const auto word = [&] {
            return little_endian<std::uint32_t>(take(4));
        };
        const auto read_text = [&] {
            const auto length = word();
            const auto offset = static_cast<std::uint32_t>(position);
            if (!valid_wire_utf8(take(length)))
                malformed();
            return std::pair{offset, length};
        };
        if (word() != skb2::magic || static_cast<skb2::MessageKind>(byte()) != skb2::MessageKind::value)
            malformed();

        struct Frame {
            std::uint32_t node, remaining, last = end;
        };

        struct Member {
            std::uint32_t node, first, numeric;
        };

        std::vector<Frame> frames;
        std::vector<std::uint32_t> members;
        std::vector<Member> ordered;
        const auto key = [&](std::uint32_t index) {
            const auto &entry = nodes_[index];
            return bytes_.substr(entry.key_offset, entry.key_size);
        };
        const auto order_members = [&](std::uint32_t index) {
            auto &object = nodes_[index];
            if (object.size < 2)
                return;
            members.clear();
            ordered.clear();
            for (auto child = object.child; child != end; child = nodes_[child].next)
                members.push_back(child);
            std::ranges::sort(members, [&](auto left, auto right) {
                return std::pair{key(left), left} < std::pair{key(right), right};
            });
            // Duplicates take the last value at the first occurrence. Numeric keys
            // come first, in JavaScript own-key enumeration order.
            for (std::size_t first = 0; first < members.size();) {
                auto next = first + 1;
                while (next < members.size() && key(members[next]) == key(members[first]))
                    ++next;
                ordered.push_back(
                    {members[next - 1],
                     members[first],
                     array_index(key(members[first])).value_or(UINT32_MAX)}
                );
                first = next;
            }
            std::ranges::sort(ordered, [](const Member &left, const Member &right) {
                return std::tie(left.numeric, left.first) < std::tie(right.numeric, right.first);
            });
            object.size = static_cast<std::uint32_t>(ordered.size());
            auto *link = &object.child;
            for (const auto &member : ordered) {
                *link = member.node;
                link = &nodes_[member.node].next;
            }
            *link = end;
        };

        do {
            const auto index = static_cast<std::uint32_t>(nodes_.size());
            Node node;
            if (!frames.empty()) {
                auto &parent = frames.back();
                auto &container = nodes_[parent.node];
                if (container.kind == skb2::ValueTag::object)
                    std::tie(node.key_offset, node.key_size) = read_text();
                if (parent.last == end)
                    container.child = index;
                else
                    nodes_[parent.last].next = index;
                parent.last = index;
                --parent.remaining;
            }
            node.kind = static_cast<skb2::ValueTag>(byte());
            switch (node.kind) {
            case skb2::ValueTag::null:
            case skb2::ValueTag::false_value:
            case skb2::ValueTag::true_value:
                break;
            case skb2::ValueTag::number: {
                node.offset = static_cast<std::uint32_t>(position);
                const auto bits = little_endian<std::uint64_t>(take(8));
                if (!std::isfinite(std::bit_cast<double>(bits)))
                    malformed();
                break;
            }
            case skb2::ValueTag::string:
                std::tie(node.offset, node.size) = read_text();
                break;
            case skb2::ValueTag::array:
            case skb2::ValueTag::object:
                node.size = word();
                if (node.size > (bytes.size() - position) / (node.kind == skb2::ValueTag::object ? 5U : 1U))
                    malformed();
                if (node.size)
                    frames.push_back({index, node.size});
                break;
            default:
                malformed();
            }
            nodes_.push_back(node);
            while (!frames.empty() && !frames.back().remaining) {
                const auto frame = frames.back();
                frames.pop_back();
                if (nodes_[frame.node].kind == skb2::ValueTag::object)
                    order_members(frame.node);
            }
        } while (!frames.empty());
        if (position != bytes.size())
            malformed();
    }

    bool WireValue::is_null() const {
        return node().kind == skb2::ValueTag::null;
    }

    bool WireValue::is_boolean() const {
        return node().kind == skb2::ValueTag::false_value ||
               node().kind == skb2::ValueTag::true_value;
    }

    bool WireValue::is_number() const {
        return node().kind == skb2::ValueTag::number;
    }

    bool WireValue::is_string() const {
        return node().kind == skb2::ValueTag::string;
    }

    bool WireValue::is_array() const {
        return node().kind == skb2::ValueTag::array;
    }

    bool WireValue::is_object() const {
        return node().kind == skb2::ValueTag::object;
    }

    bool WireValue::boolean() const {
        if (!is_boolean())
            throw WireShapeError{};
        return node().kind == skb2::ValueTag::true_value;
    }

    double WireValue::number() const {
        if (!is_number())
            throw WireShapeError{};
        return std::bit_cast<double>(little_endian<std::uint64_t>(
            input_->bytes_.substr(node().offset, sizeof(std::uint64_t))
        ));
    }

    std::string_view WireValue::string() const {
        if (!is_string())
            throw WireShapeError{};
        return input_->bytes_.substr(node().offset, node().size);
    }

    std::string_view WireValue::key() const {
        return input_->bytes_.substr(node().key_offset, node().key_size);
    }

    std::size_t WireValue::size() const {
        return is_array() || is_object() ? node().size : (is_null() ? 0 : 1);
    }

    WireValue::Iterator WireValue::begin() const {
        return {input_,
                is_array() || is_object() ? node().child : (is_null() ? WireInput::end : index_),
                is_array() || is_object()};
    }

    std::optional<WireValue> WireValue::find(std::string_view name) const {
        if (is_object())
            for (const auto value : *this)
                if (value.key() == name)
                    return value;
        return {};
    }

    WireValue WireValue::at(std::string_view name) const {
        if (const auto value = find(name))
            return *value;
        throw WireShapeError{};
    }

    WireValue WireValue::at(std::size_t index) const {
        if (!is_array() || index >= size())
            throw WireShapeError{};
        auto child = begin();
        while (index > 0) {
            --index;
            ++child;
        }
        return *child;
    }
} // namespace serakki
