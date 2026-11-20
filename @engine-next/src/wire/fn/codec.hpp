#pragma once

#include "wire/service/reader.hpp"
#include "wire/service/writer.hpp"
#include "wire/type/keyed.hpp"
#include "wire/type/nullable.hpp"

#include <array>
#include <boost/describe.hpp>
#include <boost/mp11.hpp>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

// The SKB3 layout of a type is fully determined by the type: described structs
// encode their public members in declaration order, enums their underlying
// value, variants their index and then the alternative. No names reach the wire.
namespace serakki::inline next {
    namespace codec_detail {
        template <class> inline constexpr bool vector = false;
        template <class T> inline constexpr bool vector<std::vector<T>> = true;
        template <class> inline constexpr bool optional = false;
        template <class T> inline constexpr bool optional<std::optional<T>> = true;
        template <class> inline constexpr bool nullable = false;
        template <class T> inline constexpr bool nullable<Nullable<T>> = true;
        template <class> inline constexpr bool variant = false;
        template <class... T> inline constexpr bool variant<std::variant<T...>> = true;
        // A struct deriving from its `variant_type`, so recursive layouts can name themselves.
        template <class T>
        concept named_variant = requires { typename T::variant_type; };
        // A variant whose alternatives carry stable operation codes, written instead of the index.
        template <class> inline constexpr bool operations = false;
        template <class... T>
        inline constexpr bool operations<std::variant<T...>> = (requires { T::op; } && ...);
        template <class> inline constexpr bool array = false;
        template <class T, std::size_t N> inline constexpr bool array<std::array<T, N>> = true;
        template <class> inline constexpr bool keyed = false;
        template <class K, class V> inline constexpr bool keyed<Keyed<K, V>> = true;
        template <class T>
        inline constexpr bool described = boost::describe::has_describe_members<T>::value;

        template <class T>
        using members = boost::describe::describe_members<T, boost::describe::mod_public>;
    } // namespace codec_detail

    // The fewest bytes any value of `T` encodes to; bounds untrusted counts.
    template <class T> consteval std::size_t minimum_size() {
        using namespace codec_detail;
        if constexpr (std::is_same_v<T, std::monostate>)
            return 0;
        else if constexpr (std::is_same_v<T, double>)
            return 8;
        else if constexpr (array<T>)
            return std::tuple_size_v<T> * minimum_size<typename T::value_type>();
        else if constexpr (described<T>) {
            std::size_t total = 0;
            boost::mp11::mp_for_each<members<T>>([&](auto member) {
                total += minimum_size<std::remove_cvref_t<decltype(std::declval<T>().*member.pointer)>>();
            });
            return total;
        } else
            return 1;
    }

    template <class T> void encode(Writer &output, const T &value) {
        using namespace codec_detail;
        if constexpr (std::is_same_v<T, std::monostate>)
            return;
        else if constexpr (std::is_same_v<T, bool>)
            output.byte(value ? 1 : 0);
        else if constexpr (std::is_enum_v<T>)
            output.varint(static_cast<std::uint64_t>(std::to_underlying(value)));
        else if constexpr (std::is_integral_v<T> && std::is_unsigned_v<T>)
            output.varint(value);
        else if constexpr (std::is_integral_v<T>)
            output.zigzag(value);
        else if constexpr (std::is_same_v<T, double>)
            output.f64(value);
        else if constexpr (std::is_same_v<T, std::string>)
            output.text(value);
        else if constexpr (optional<T>) {
            output.byte(value ? 1 : 0);
            if (value)
                encode(output, *value);
        } else if constexpr (nullable<T>)
            encode(output, value.value);
        else if constexpr (vector<T>) {
            output.varint(value.size());
            for (const auto &entry : value)
                encode(output, entry);
        } else if constexpr (array<T>) {
            for (const auto &entry : value)
                encode(output, entry);
        } else if constexpr (keyed<T>) {
            output.varint(value.entries.size());
            for (const auto &[key, entry] : value.entries) {
                encode(output, key);
                encode(output, entry);
            }
        } else if constexpr (named_variant<T>)
            encode(output, static_cast<const typename T::variant_type &>(value));
        else if constexpr (variant<T>) {
            boost::mp11::mp_with_index<std::variant_size_v<T>>(value.index(), [&](auto index) {
                using Alternative = std::variant_alternative_t<index, T>;
                if constexpr (operations<T>)
                    output.varint(Alternative::op);
                else
                    output.varint(index);
                encode(output, *std::get_if<index>(&value));
            });
        } else if constexpr (described<T>)
            boost::mp11::mp_for_each<members<T>>([&](auto member) { encode(output, value.*member.pointer); });
        else
            static_assert(false, "Type has no SKB3 layout.");
    }

    // Decodes into a default-constructed value; failures latch on the reader.
    template <class T> void decode(Reader &input, T &value) {
        using namespace codec_detail;
        if constexpr (std::is_same_v<T, std::monostate>)
            return;
        else if constexpr (std::is_same_v<T, bool>) {
            const auto raw = input.byte();
            if (raw > 1)
                input.fail();
            value = raw == 1;
        } else if constexpr (std::is_enum_v<T>) {
            static_assert(boost::describe::has_describe_enumerators<T>::value, "Enums on the wire are described.");
            const auto raw = input.varint();
            bool known = false;
            boost::mp11::mp_for_each<boost::describe::describe_enumerators<T>>([&](auto enumerator) {
                known |= static_cast<std::uint64_t>(std::to_underlying(enumerator.value)) == raw;
            });
            if (!known)
                input.fail();
            value = static_cast<T>(raw);
        } else if constexpr (std::is_integral_v<T> && std::is_unsigned_v<T>) {
            const auto raw = input.varint();
            if (raw > std::numeric_limits<T>::max())
                input.fail();
            value = static_cast<T>(raw);
        } else if constexpr (std::is_integral_v<T>) {
            const auto raw = input.zigzag();
            if (raw < std::numeric_limits<T>::min() || raw > std::numeric_limits<T>::max())
                input.fail();
            value = static_cast<T>(raw);
        } else if constexpr (std::is_same_v<T, double>)
            value = input.f64();
        else if constexpr (std::is_same_v<T, std::string>)
            value = input.text();
        else if constexpr (optional<T>) {
            bool present = false;
            decode(input, present);
            if (present)
                decode(input, value.emplace());
        } else if constexpr (nullable<T>)
            decode(input, value.value);
        else if constexpr (vector<T>) {
            const auto count = input.count(minimum_size<typename T::value_type>());
            value.resize(count);
            for (auto &entry : value)
                decode(input, entry);
        } else if constexpr (array<T>) {
            for (auto &entry : value)
                decode(input, entry);
        } else if constexpr (keyed<T>) {
            using Entry = typename decltype(value.entries)::value_type;
            const auto count = input.count(
                minimum_size<typename Entry::first_type>() + minimum_size<typename Entry::second_type>()
            );
            value.entries.resize(count);
            for (auto &[key, entry] : value.entries) {
                decode(input, key);
                decode(input, entry);
            }
        } else if constexpr (named_variant<T>)
            decode(input, static_cast<typename T::variant_type &>(value));
        else if constexpr (variant<T>) {
            auto index = input.varint();
            if constexpr (operations<T>) {
                const auto code = index;
                index = std::variant_size_v<T>;
                boost::mp11::mp_for_each<boost::mp11::mp_iota_c<std::variant_size_v<T>>>([&](auto alternative) {
                    if (std::variant_alternative_t<alternative, T>::op == code)
                        index = alternative;
                });
            }
            if (index >= std::variant_size_v<T>) {
                input.fail();
                return;
            }
            boost::mp11::mp_with_index<std::variant_size_v<T>>(static_cast<std::size_t>(index), [&](auto alternative) {
                decode(input, value.template emplace<alternative>());
            });
        } else if constexpr (described<T>)
            boost::mp11::mp_for_each<members<T>>([&](auto member) { decode(input, value.*member.pointer); });
        else
            static_assert(false, "Type has no SKB3 layout.");
    }
} // namespace serakki::inline next
