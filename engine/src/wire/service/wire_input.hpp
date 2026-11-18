#pragma once

#include <cstddef>
#include <cstdint>
#include <exception>
#include <optional>
#include <string_view>
#include <vector>

namespace serakki {
    class WireValue;

    // Views exist only while one validated input and its borrowed SKB2 bytes live.
    // The index links immediate children and points directly to scalar bytes.
    class WireInput {
      public:
        explicit WireInput(std::string_view bytes);
        WireInput(const WireInput &) = delete;
        WireInput &operator=(const WireInput &) = delete;
        [[nodiscard]] WireValue root() const &;
        WireValue root() const && = delete;

      private:
        enum class Kind : std::uint8_t {
            null,
            false_value,
            true_value,
            number,
            string,
            array,
            object
        };
        static constexpr std::uint32_t end = UINT32_MAX;

        struct Node {
            std::uint32_t child = end, next = end;
            std::uint32_t offset = 0, size = 0, key_offset = 0, key_size = 0;
            Kind kind = Kind::null;
        };

        std::string_view bytes_;
        std::vector<Node> nodes_;
        friend class WireValue;
    };

    struct WireShapeError final : std::exception {};

    class WireValue {
      public:
        WireValue() = default;

        class Iterator {
          public:
            Iterator() = default;

            [[nodiscard]] WireValue operator*() const {
                return {*input_, index_};
            }

            Iterator &operator++() {
                index_ = children_ ? input_->nodes_[index_].next : WireInput::end;
                return *this;
            }

            [[nodiscard]] bool operator==(const Iterator &) const = default;

          private:
            Iterator(const WireInput *input, std::uint32_t index, bool children)
                : input_(input), index_(index), children_(children) {
            }

            const WireInput *input_ = nullptr;
            std::uint32_t index_ = WireInput::end;
            bool children_ = false;
            friend class WireValue;
        };

        [[nodiscard]] bool is_null() const;
        [[nodiscard]] bool is_boolean() const;
        [[nodiscard]] bool is_number() const;
        [[nodiscard]] bool is_string() const;
        [[nodiscard]] bool is_array() const;

        [[nodiscard]] bool operator==(std::string_view text) const {
            return is_string() && string() == text;
        }

        [[nodiscard]] bool is_object() const;
        [[nodiscard]] bool boolean() const;
        [[nodiscard]] double number() const;
        [[nodiscard]] std::string_view string() const;
        [[nodiscard]] std::string_view key() const;
        [[nodiscard]] std::size_t size() const;

        [[nodiscard]] bool empty() const {
            return size() == 0;
        }

        [[nodiscard]] Iterator begin() const;

        [[nodiscard]] Iterator end() const {
            return {input_, WireInput::end, is_array() || is_object()};
        }

        [[nodiscard]] std::optional<WireValue> find(std::string_view name) const;

        [[nodiscard]] bool contains(std::string_view name) const {
            return find(name).has_value();
        }

        [[nodiscard]] WireValue at(std::string_view name) const;
        [[nodiscard]] WireValue at(std::size_t index) const;

        [[nodiscard]] bool flag(std::string_view name, bool fallback) const {
            if (!is_object())
                throw WireShapeError{};
            const auto value = find(name);
            return value ? value->boolean() : fallback;
        }

      private:
        WireValue(const WireInput &input, std::uint32_t index) : input_(&input), index_(index) {
        }

        [[nodiscard]] const WireInput::Node &node() const {
            static constexpr WireInput::Node absent;
            return input_ ? input_->nodes_[index_] : absent;
        }

        const WireInput *input_ = nullptr;
        std::uint32_t index_ = WireInput::end;
        friend class WireInput;
    };

    inline WireValue WireInput::root() const & {
        return {*this, 0};
    }
} // namespace serakki
