#pragma once

#include "game_error/error/failure.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_input.hpp"

#include <algorithm>
#include <concepts>
#include <initializer_list>
#include <stdexcept>
#include <string>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::test {
    // Mutable authored fixtures can deliberately express invalid domain inputs.
    // All native admissions and reply assertions still cross the actual byte codec.
    class Fixture {
      public:
        using Array = std::vector<Fixture>;
        using Members = std::vector<std::pair<std::string, Fixture>>;

        Fixture() = default;

        Fixture(std::nullptr_t) {
        }

        Fixture(bool value) : value_(value) {
        }

        Fixture(double value) : value_(value) {
        }

        template <std::integral T> Fixture(T value) : Fixture(static_cast<double>(value)) {
        }

        Fixture(std::string value) : value_(std::move(value)) {
        }

        Fixture(std::string_view value) : Fixture(std::string(value)) {
        }

        Fixture(const char *value) : Fixture(std::string_view(value)) {
        }

        Fixture(std::initializer_list<Members::value_type> members) : value_(Members(members)) {
        }

        [[nodiscard]] static Fixture object() {
            Fixture result;
            result.value_ = Members{};
            return result;
        }

        [[nodiscard]] static Fixture array(std::initializer_list<Fixture> entries = {}) {
            Fixture result;
            result.value_ = Array(entries);
            return result;
        }

        [[nodiscard]] bool is_null() const {
            return std::holds_alternative<std::monostate>(value_);
        }

        [[nodiscard]] explicit operator bool() const {
            return std::get<bool>(value_);
        }

        [[nodiscard]] bool contains(std::string_view name) const {
            if (const auto *members = std::get_if<Members>(&value_))
                return find(*members, name) != members->end();
            return false;
        }

        [[nodiscard]] std::size_t size() const {
            if (const auto *members = std::get_if<Members>(&value_))
                return members->size();
            if (const auto *array = std::get_if<Array>(&value_))
                return array->size();
            return is_null() ? 0 : 1;
        }

        [[nodiscard]] bool empty() const {
            return size() == 0;
        }

        [[nodiscard]] const Fixture &at(std::string_view name) const {
            const auto &entries = members();
            const auto found = find(entries, name);
            if (found == entries.end())
                throw std::out_of_range("Missing fixture field: " + std::string(name));
            return found->second;
        }

        [[nodiscard]] const Fixture &at(std::size_t index) const {
            return std::get<Array>(value_).at(index);
        }

        [[nodiscard]] Fixture &operator[](std::string_view name) {
            if (is_null())
                value_ = Members{};
            auto &entries = std::get<Members>(value_);
            const auto found = find(entries, name);
            if (found != entries.end())
                return found->second;
            return entries.emplace_back(name, Fixture{}).second;
        }

        [[nodiscard]] const Fixture &operator[](std::string_view name) const {
            return at(name);
        }

        [[nodiscard]] Fixture &operator[](std::size_t index) {
            return std::get<Array>(value_).at(index);
        }

        [[nodiscard]] const Fixture &operator[](std::size_t index) const {
            return at(index);
        }

        [[nodiscard]] Fixture &front() {
            return std::get<Array>(value_).front();
        }

        [[nodiscard]] const Fixture &front() const {
            return std::get<Array>(value_).front();
        }

        [[nodiscard]] const Fixture &back() const {
            return std::get<Array>(value_).back();
        }

        [[nodiscard]] const Members &members() const {
            return std::get<Members>(value_);
        }

        [[nodiscard]] auto begin() {
            return std::get<Array>(value_).begin();
        }

        [[nodiscard]] auto end() {
            return std::get<Array>(value_).end();
        }

        [[nodiscard]] auto begin() const {
            return std::get<Array>(value_).begin();
        }

        [[nodiscard]] auto end() const {
            return std::get<Array>(value_).end();
        }

        template <typename T> [[nodiscard]] T number() const {
            return static_cast<T>(std::get<double>(value_));
        }

        void erase(std::string_view name) {
            std::erase_if(std::get<Members>(value_), [&](const auto &entry) {
                return entry.first == name;
            });
        }

        void push_back(Fixture entry) {
            std::get<Array>(value_).push_back(std::move(entry));
        }

        [[nodiscard]] bool operator==(const Fixture &) const = default;

        void append(BinaryReplyWriter &output) const {
            std::visit(
                [&](const auto &value) {
                    using T = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<T, std::monostate>)
                        output.null_value();
                    else if constexpr (std::is_same_v<T, bool>)
                        output.boolean_value(value);
                    else if constexpr (std::is_same_v<T, double>)
                        output.number_value(value);
                    else if constexpr (std::is_same_v<T, std::string>)
                        output.string_value(value);
                    else if constexpr (std::is_same_v<T, Members>) {
                        output.object(value.size());
                        for (const auto &[key, child] : value) {
                            output.text(key);
                            child.append(output);
                        }
                    } else if constexpr (std::is_same_v<T, Array>) {
                        output.array(value.size());
                        for (const auto &child : value)
                            child.append(output);
                    } else
                        static_assert(std::is_same_v<T, void>);
                },
                value_
            );
        }

      private:
        template <typename Entries>
        static auto find(Entries &entries, std::string_view name) -> decltype(entries.begin()) {
            return std::ranges::find(entries, name, &Members::value_type::first);
        }

        std::variant<std::monostate, bool, double, std::string, Array, Members> value_;
    };

    inline void write_fixture(BinaryReplyWriter &output, const Fixture &fixture) {
        output.begin_value();
        fixture.append(output);
    }

    inline Fixture read_fixture(WireValue value) {
        if (value.is_object()) {
            auto result = Fixture::object();
            for (const auto child : value)
                result[child.key()] = read_fixture(child);
            return result;
        }
        if (value.is_array()) {
            auto result = Fixture::array();
            for (const auto child : value)
                result.push_back(read_fixture(child));
            return result;
        }
        if (value.is_number())
            return value.number();
        if (value.is_boolean())
            return value.boolean();
        if (value.is_string())
            return value.string();
        return nullptr;
    }

    inline Fixture read_fixture(std::string_view bytes) {
        const WireInput message(bytes);
        return read_fixture(message.root());
    }

    inline Fixture wire_failure(const Failure &failure) {
        WireBytes bytes;
        BinaryReplyWriter output(bytes);
        output.begin_value();
        output.failure(failure);
        return read_fixture(bytes.view());
    }

    inline Fixture wire_reference(const Fixture &failure, FailureField field) {
        for (std::size_t index = 1; index < failure.size(); ++index) {
            const auto &reference = failure.at(index);
            if (reference.at(0) == std::to_underlying(field))
                return reference.at(1);
        }
        throw std::out_of_range("Missing wire failure reference.");
    }

    // The temporary owns both the encoded bytes and their index through the call.
    class FixtureInput {
      public:
        explicit FixtureInput(const Fixture &fixture) : bytes_(encode(fixture)), input_(bytes_) {
        }

        [[nodiscard]] operator WireValue() const {
            return input_.root();
        }

      private:
        static std::string encode(const Fixture &fixture) {
            WireBytes bytes;
            BinaryReplyWriter writer(bytes);
            write_fixture(writer, fixture);
            return std::string(bytes.view());
        }

        std::string bytes_;
        WireInput input_;
    };
} // namespace serakki::test
