// long-file: 541 lines; one generator: the TypeScript mirror of the SKB3 layout rules in codec.hpp, whose naming, layout, encoder and decoder emission recurse through each other type by type.
#pragma once

#include "wire/fn/codec.hpp"

#include <array>
#include <cctype>
#include <format>
#include <map>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

// TypeScript mirror of the SKB3 layout. JavaScript shapes:
// - described struct members become camelCase keys, or the key a struct maps in
//   `js_keys`; optional members are omitted keys, `Nullable` members are `null`;
// - variant alternatives are objects discriminated by their `variant_key` and
//   `variant_tag`, plus constant `variant_fields`; alternatives sharing a tag are
//   told apart by a TypeScript `variant_when` predicate on `v`; an alternative
//   with `variant_literal` is that bare string; alternatives with `op` form an
//   operation variant written as `{ op, payload }`;
// - `Keyed` is an object keyed by decimal numbers;
// - enums are numbers, or enumerator names (`__` as `:`, `_` as `-`, a trailing
//   `_` dropped) when the enum opts into `text_enum`.
namespace serakki::inline next {
    template <class> inline constexpr bool text_enum = false;

    namespace typescript_detail {
        using Pairs = std::vector<std::pair<std::string_view, std::string_view>>;

        template <class T> consteval std::string_view qualified_name() {
            std::string_view name = __PRETTY_FUNCTION__;
            const auto start = name.find("T = ") + 4;
            return name.substr(start, name.rfind(']') - start);
        }

        // The unqualified C++ name, unique across the protocol; a template
        // instance keeps its template's name with a hash of its arguments.
        template <class T> std::string type_name() {
            const auto qualified = qualified_name<T>();
            const auto arguments = qualified.find('<');
            auto name = qualified.substr(0, arguments);
            if (const auto separator = name.rfind("::"); separator != std::string_view::npos)
                name = name.substr(separator + 2);
            std::string result(name);
            if (arguments != std::string_view::npos) {
                std::uint32_t hash = 2166136261u;
                for (const auto character : qualified)
                    hash = (hash ^ static_cast<unsigned char>(character)) * 16777619u;
                result += std::format("_{:08x}", hash);
            }
            return result;
        }

        inline std::string camel(std::string_view snake) {
            std::string result;
            bool upper = false;
            for (const auto character : snake) {
                if (character == '_')
                    upper = true;
                else {
                    result += upper ? static_cast<char>(std::toupper(static_cast<unsigned char>(character)))
                                    : character;
                    upper = false;
                }
            }
            return result;
        }

        // `job__started` names "job:started"; a single underscore is a hyphen.
        inline std::string text_name(std::string_view enumerator) {
            if (enumerator.ends_with('_'))
                enumerator.remove_suffix(1);
            std::string result;
            for (std::size_t index = 0; index < enumerator.size(); ++index)
                if (enumerator[index] != '_')
                    result += enumerator[index];
                else if (index + 1 < enumerator.size() && enumerator[index + 1] == '_') {
                    result += ':';
                    ++index;
                } else
                    result += '-';
            return result;
        }

        template <class T> std::string js_key(std::string_view member) {
            if constexpr (requires { T::js_keys; })
                for (const auto &[from, to] : T::js_keys)
                    if (from == member)
                        return std::string(to);
            return camel(member);
        }

        template <class T> Pairs fields() {
            if constexpr (requires { T::variant_fields; })
                return {T::variant_fields.begin(), T::variant_fields.end()};
            else
                return {};
        }

        // A tag is a string, or a number for numerically discriminated alternatives.
        template <class T> std::string tag_literal() {
            if constexpr (std::is_arithmetic_v<std::remove_cvref_t<decltype(T::variant_tag)>>)
                return std::to_string(T::variant_tag);
            else
                return std::format("\"{}\"", T::variant_tag);
        }

        template <class T>
        concept tagged = requires {
            T::variant_key;
            T::variant_tag;
        };
        template <class T>
        concept literal = requires { T::variant_literal; };
        template <class T>
        concept operation = requires { T::op; };
        template <class T>
        concept guarded = requires { T::variant_when; };
        // A reply struct that JS reads as an array of its members in order; an
        // optional member may only trail and is left out when absent.
        template <class T>
        concept tuple = requires { T::js_tuple; };

        template <class T> struct Alternatives;
        template <class... T> struct Alternatives<std::variant<T...>> {
            static constexpr bool operations = (operation<T> && ...);
            static constexpr bool tagged = ((typescript_detail::tagged<T> || literal<T> || guarded<T>) && ...);
        };

        // The encoder admits every JS number the C++ type holds exactly, so a value
        // outside its semantic range still reaches the engine, which owns that refusal.
        // The maximum drops the bits a double cannot carry to stay within the type.
        template <class T> constexpr std::pair<double, double> integer_limits() {
            using limits = std::numeric_limits<T>;
            static_assert(!std::is_signed_v<T> || sizeof(T) <= 4, "JS zigzag doubling is exact only below 2^52");
            constexpr int dropped = limits::digits > 53 ? limits::digits - 53 : 0;
            return {static_cast<double>(limits::min()), static_cast<double>(limits::max() - ((T{1} << dropped) - 1))};
        }
    } // namespace typescript_detail

    // Generates encoders for request types and decoders for reply types, each
    // once per named type, plus a canonical layout description for the schema hash.
    class TypeScriptCodec {
      public:
        template <class T> std::string encode_function() {
            return encode_named<T>();
        }

        template <class T> std::string decode_function() {
            return decode_named<T>();
        }

        [[nodiscard]] std::string encoders() const {
            return join(encoders_);
        }

        [[nodiscard]] std::string decoders() const {
            return join(decoders_);
        }

        [[nodiscard]] std::string layout() const {
            return join(layouts_);
        }

      private:
        static std::string join(const std::map<std::string, std::string> &parts) {
            std::string result;
            for (const auto &[name, source] : parts)
                result += source;
            return result;
        }

        template <class T> struct VariantOf {
            using type = T;
        };
        template <codec_detail::named_variant T> struct VariantOf<T> {
            using type = typename T::variant_type;
        };
        template <class T> using variant_of = typename VariantOf<T>::type;

        template <class T> static constexpr bool named = std::is_enum_v<T> || codec_detail::described<T> ||
                                                         codec_detail::variant<T> ||
                                                         codec_detail::named_variant<T>;

        // Layout text of one type, for the schema hash.
        template <class T> std::string layout_of() {
            using namespace codec_detail;
            if constexpr (std::is_same_v<T, std::monostate>)
                return "null";
            else if constexpr (std::is_same_v<T, bool>)
                return "bool";
            else if constexpr (named<T>)
                return typescript_detail::type_name<T>();
            else if constexpr (std::is_integral_v<T>)
                return std::format("{}{}", std::is_signed_v<T> ? "i" : "u", sizeof(T) * 8);
            else if constexpr (std::is_same_v<T, double>)
                return "f64";
            else if constexpr (std::is_same_v<T, std::string>)
                return "text";
            else if constexpr (optional<T>)
                return layout_of<typename T::value_type>() + "?";
            else if constexpr (nullable<T>)
                return layout_of<typename decltype(T{}.value)::value_type>() + "|null";
            else if constexpr (vector<T>)
                return "[" + layout_of<typename T::value_type>() + "]";
            else if constexpr (array<T>)
                return std::format("[{};{}]", layout_of<typename T::value_type>(), std::tuple_size_v<T>);
            else if constexpr (keyed<T>) {
                using Entry = typename decltype(T{}.entries)::value_type;
                return "{" + layout_of<typename Entry::first_type>() + ":" +
                       layout_of<typename Entry::second_type>() + "}";
            } else
                static_assert(false, "Type has no TypeScript layout.");
        }

        // An expression encoding `value` (a TypeScript expression of type unknown).
        template <class T> std::string encode_expression(const std::string &value, const std::string &label) {
            using namespace codec_detail;
            if constexpr (std::is_same_v<T, std::monostate>)
                return std::format("({} === null || failFn(w, \"{}\"))", value, label);
            else if constexpr (std::is_same_v<T, bool>)
                return std::format("booleanFn(w, {}, \"{}\")", value, label);
            else if constexpr (named<T>)
                return std::format("encode_{}(w, {})", encode_named<T>(), value);
            else if constexpr (std::is_integral_v<T>) {
                const auto [minimum, maximum] = typescript_detail::integer_limits<T>();
                return std::format(
                    "{}(w, {}, {}, {}, \"{}\")",
                    std::is_signed_v<T> ? "signedFn" : "unsignedFn",
                    value,
                    minimum,
                    maximum,
                    label
                );
            } else if constexpr (std::is_same_v<T, double>)
                return std::format("realFn(w, {}, \"{}\")", value, label);
            else if constexpr (std::is_same_v<T, std::string>)
                return std::format("textFn(w, {}, \"{}\")", value, label);
            else if constexpr (optional<T>)
                return std::format(
                    "({0} === undefined ? (byteFn(w, 0), true) : (byteFn(w, 1), {1}))",
                    value,
                    encode_expression<typename T::value_type>(value, label)
                );
            else if constexpr (nullable<T>)
                return std::format(
                    "({0} === null ? (byteFn(w, 0), true) : (byteFn(w, 1), {1}))",
                    value,
                    encode_expression<typename decltype(T{}.value)::value_type>(value, label)
                );
            else if constexpr (vector<T>)
                return std::format(
                    "arrayFn(w, {}, (entry) => {}, \"{}\")",
                    value,
                    encode_expression<typename T::value_type>("entry", label),
                    label
                );
            else if constexpr (array<T>)
                return std::format(
                    "fixedFn(w, {}, {}, (entry) => {}, \"{}\")",
                    value,
                    std::tuple_size_v<T>,
                    encode_expression<typename T::value_type>("entry", label),
                    label
                );
            else if constexpr (keyed<T>) {
                using Entry = typename decltype(T{}.entries)::value_type;
                return std::format(
                    "keyedFn(w, {}, (key) => {}, (entry) => {}, \"{}\")",
                    value,
                    encode_expression<typename Entry::first_type>("key", label),
                    encode_expression<typename Entry::second_type>("entry", label),
                    label
                );
            } else
                static_assert(false, "Type has no TypeScript layout.");
        }

        // An expression decoding one value of `T` from the reader `r`.
        template <class T> std::string decode_expression() {
            using namespace codec_detail;
            if constexpr (std::is_same_v<T, std::monostate>)
                return "null";
            else if constexpr (std::is_same_v<T, bool>)
                return "booleanFn(r)";
            else if constexpr (named<T>)
                return std::format("decode_{}(r)", decode_named<T>());
            else if constexpr (std::is_integral_v<T>)
                return std::is_signed_v<T> ? "signedFn(r)" : "unsignedFn(r)";
            else if constexpr (std::is_same_v<T, double>)
                return "realFn(r)";
            else if constexpr (std::is_same_v<T, std::string>)
                return "textFn(r)";
            else if constexpr (nullable<T>)
                return std::format(
                    "(booleanFn(r) ? {} : null)",
                    decode_expression<typename decltype(T{}.value)::value_type>()
                );
            else if constexpr (vector<T>)
                return std::format(
                    "arrayFn(r, {}, () => {})",
                    minimum_size<typename T::value_type>(),
                    decode_expression<typename T::value_type>()
                );
            else if constexpr (array<T>)
                return std::format(
                    "Array.from({{ length: {} }}, () => {})",
                    std::tuple_size_v<T>,
                    decode_expression<typename T::value_type>()
                );
            else if constexpr (keyed<T>) {
                using Entry = typename decltype(T{}.entries)::value_type;
                return std::format(
                    "keyedFn(r, {}, () => {}, () => {})",
                    minimum_size<typename Entry::first_type>() + minimum_size<typename Entry::second_type>(),
                    decode_expression<typename Entry::first_type>(),
                    decode_expression<typename Entry::second_type>()
                );
            } else
                static_assert(false, "Type has no TypeScript layout (optional is a struct member only).");
        }

        template <class T> std::string encode_named() {
            const auto name = typescript_detail::type_name<T>();
            if (encoders_.contains(name))
                return name;
            encoders_[name];
            std::string body;
            if constexpr (std::is_enum_v<T>)
                body = encode_enum<T>(name);
            else if constexpr (codec_detail::variant<variant_of<T>>)
                body = encode_variant<variant_of<T>>(name);
            else
                body = encode_struct<T>(name);
            encoders_[name] =
                std::format("const encode_{} = (w: WriterState, v: unknown): boolean => {{\n{}}};\n", name, body);
            layouts_[name] = std::format("{}={};", name, describe_layout<T>());
            return name;
        }

        template <class T> std::string decode_named() {
            const auto name = typescript_detail::type_name<T>();
            if (decoders_.contains(name))
                return name;
            decoders_[name];
            std::string body;
            if constexpr (std::is_enum_v<T>) {
                boost::mp11::mp_for_each<boost::describe::describe_enumerators<T>>([&](auto enumerator) {
                    body += std::format(
                        "\t\tcase {}: return {};\n",
                        std::to_underlying(enumerator.value),
                        text_enum<T> ? std::format("\"{}\"", typescript_detail::text_name(enumerator.name))
                                     : std::to_string(std::to_underlying(enumerator.value))
                    );
                });
                body = std::format("\tswitch (unsignedFn(r)) {{\n{}\t\tdefault: r.failed = true; return 0;\n\t}}\n", body);
            } else if constexpr (codec_detail::variant<variant_of<T>>) {
                using Variant = variant_of<T>;
                boost::mp11::mp_for_each<boost::mp11::mp_iota_c<std::variant_size_v<Variant>>>([&](auto index) {
                    using Alternative = std::variant_alternative_t<index, Variant>;
                    body += std::format("\t\tcase {}: return {};\n", index.value, decode_expression<Alternative>());
                });
                body = std::format("\tswitch (unsignedFn(r)) {{\n{}\t\tdefault: r.failed = true; return null;\n\t}}\n", body);
            } else if constexpr (typescript_detail::literal<T>)
                body = std::format("\treturn \"{}\";\n", T::variant_literal);
            else if constexpr (typescript_detail::tuple<T>) {
                std::string members;
                boost::mp11::mp_for_each<codec_detail::members<T>>([&](auto member) {
                    using Member = std::remove_cvref_t<decltype(T{}.*member.pointer)>;
                    if constexpr (codec_detail::optional<Member>)
                        members += std::format("\tif (booleanFn(r)) o.push({});\n",
                                               decode_expression<typename Member::value_type>());
                    else
                        members += std::format("\to.push({});\n", decode_expression<Member>());
                });
                body = std::format("\tconst o: unknown[] = [];\n{}\treturn o;\n", members);
            } else {
                std::string members;
                if constexpr (typescript_detail::tagged<T>)
                    members += std::format("\to.{} = {};\n", T::variant_key, typescript_detail::tag_literal<T>());
                for (const auto &[key, constant] : typescript_detail::fields<T>())
                    members += std::format("\to.{} = \"{}\";\n", key, constant);
                boost::mp11::mp_for_each<codec_detail::members<T>>([&](auto member) {
                    using Member = std::remove_cvref_t<decltype(T{}.*member.pointer)>;
                    const auto key = typescript_detail::js_key<T>(member.name);
                    if constexpr (codec_detail::optional<Member>)
                        members += std::format(
                            "\tif (booleanFn(r)) o.{} = {};\n",
                            key,
                            decode_expression<typename Member::value_type>()
                        );
                    else
                        members += std::format("\to.{} = {};\n", key, decode_expression<Member>());
                });
                body = std::format("\tconst o: Record<string, unknown> = {{}};\n{}\treturn o;\n", members);
            }
            const auto reader = body.find("(r") == std::string::npos && body.find("r.") == std::string::npos ? "_r" : "r";
            decoders_[name] =
                std::format("const decode_{} = ({}: ReaderState): unknown => {{\n{}}};\n", name, reader, body);
            layouts_[name] = std::format("{}={};", name, describe_layout<T>());
            return name;
        }

        template <class T> std::string encode_enum(const std::string &name) {
            std::string cases;
            boost::mp11::mp_for_each<boost::describe::describe_enumerators<T>>([&](auto enumerator) {
                cases += std::format(
                    "\t\tcase {}: varintFn(w, {}); return true;\n",
                    text_enum<T> ? std::format("\"{}\"", typescript_detail::text_name(enumerator.name))
                                 : std::to_string(std::to_underlying(enumerator.value)),
                    std::to_underlying(enumerator.value)
                );
            });
            return std::format("\tswitch (v) {{\n{}\t\tdefault: return failFn(w, \"{}\");\n\t}}\n", cases, name);
        }

        template <class Variant> std::string encode_variant(const std::string &name) {
            using Shape = typescript_detail::Alternatives<Variant>;
            static_assert(Shape::tagged || Shape::operations, "Variants on the wire are tagged or operations.");
            if constexpr (Shape::operations) {
                std::string cases;
                boost::mp11::mp_for_each<boost::mp11::mp_iota_c<std::variant_size_v<Variant>>>([&](auto index) {
                    using Alternative = std::variant_alternative_t<index, Variant>;
                    cases += std::format(
                        "\t\tcase {0}: varintFn(w, {0}); return {1};\n",
                        Alternative::op,
                        encode_expression<Alternative>("v.payload", name)
                    );
                });
                return std::format(
                    "\tif (!isObjectFn(v) || !keysFn(v, [\"op\", \"payload\"])) return failFn(w, \"{0}\");\n\tswitch (v.op) {{\n{1}\t\tdefault: return failFn(w, \"{0}.op\");\n\t}}\n",
                    name,
                    cases
                );
            } else {
                // Literals first, then objects grouped by tag in declaration order.
                std::string literals;
                std::string key;
                std::vector<std::pair<std::string, std::string>> groups;
                boost::mp11::mp_for_each<boost::mp11::mp_iota_c<std::variant_size_v<Variant>>>([&](auto index) {
                    using Alternative = std::variant_alternative_t<index, Variant>;
                    const auto encode = std::format(
                        "{{ varintFn(w, {}); return {}; }}",
                        index.value,
                        encode_expression<Alternative>("v", name)
                    );
                    if constexpr (typescript_detail::literal<Alternative>)
                        literals += std::format("\tif (v === \"{}\") {}\n", Alternative::variant_literal, encode);
                    else if constexpr (!typescript_detail::tagged<Alternative>)
                        literals += std::format("\tif (isObjectFn(v) && {}) {}\n", Alternative::variant_when, encode);
                    else {
                        key = Alternative::variant_key;
                        std::string guard;
                        if constexpr (typescript_detail::guarded<Alternative>)
                            guard = std::format("if ({}) ", Alternative::variant_when);
                        const auto tag = typescript_detail::tag_literal<Alternative>();
                        auto group = std::find_if(groups.begin(), groups.end(), [&](const auto &entry) {
                            return entry.first == tag;
                        });
                        if (group == groups.end())
                            group = groups.insert(groups.end(), {tag, ""});
                        group->second += std::format("\t\t\t{}{}\n", guard, encode);
                    }
                });
                std::string cases;
                for (const auto &[tag, body] : groups)
                    cases += std::format("\t\tcase {}:\n{}\t\t\treturn failFn(w, \"{}\");\n", tag, body, name);
                return std::format(
                    "{0}\tif (!isObjectFn(v)) return failFn(w, \"{1}\");\n\tswitch (v.{2}) {{\n{3}\t\tdefault: return failFn(w, \"{1}.{2}\");\n\t}}\n",
                    literals,
                    name,
                    key.empty() ? "type" : key,
                    cases
                );
            }
        }

        template <class T> std::string encode_struct(const std::string &name) {
            if constexpr (typescript_detail::literal<T>)
                return std::format("\treturn v === \"{}\" || failFn(w, \"{}\");\n", T::variant_literal, name);
            else {
                std::string keys, checks, members;
                if constexpr (typescript_detail::tagged<T>) {
                    keys += std::format("\"{}\", ", T::variant_key);
                    checks += std::format(" && v.{} === {}", T::variant_key, typescript_detail::tag_literal<T>());
                }
                for (const auto &[key, constant] : typescript_detail::fields<T>()) {
                    keys += std::format("\"{}\", ", key);
                    checks += std::format(" && v.{} === \"{}\"", key, constant);
                }
                boost::mp11::mp_for_each<codec_detail::members<T>>([&](auto member) {
                    using Member = std::remove_cvref_t<decltype(T{}.*member.pointer)>;
                    const auto key = typescript_detail::js_key<T>(member.name);
                    keys += std::format("\"{}\", ", key);
                    members += std::format(
                        " &&\n\t\t{}",
                        encode_expression<Member>(std::format("v.{}", key), std::format("{}.{}", name, key))
                    );
                });
                return std::format(
                    "\tif (!isObjectFn(v) || !keysFn(v, [{1}]){2}) return failFn(w, \"{0}\");\n\treturn true{3};\n",
                    name,
                    keys,
                    checks,
                    members
                );
            }
        }

        template <class T> std::string describe_layout() {
            using namespace codec_detail;
            std::string result;
            if constexpr (std::is_enum_v<T>) {
                boost::mp11::mp_for_each<boost::describe::describe_enumerators<T>>([&](auto enumerator) {
                    result += std::format("{}:{},", enumerator.name, std::to_underlying(enumerator.value));
                });
            } else if constexpr (variant<variant_of<T>>) {
                using Variant = variant_of<T>;
                boost::mp11::mp_for_each<boost::mp11::mp_iota_c<std::variant_size_v<Variant>>>([&](auto index) {
                    result += layout_of<std::variant_alternative_t<index, Variant>>() + "|";
                });
            } else {
                if constexpr (typescript_detail::tagged<T>)
                    result += std::format("{}={},", T::variant_key, typescript_detail::tag_literal<T>());
                if constexpr (typescript_detail::literal<T>)
                    result += std::format("\"{}\"", T::variant_literal);
                if constexpr (typescript_detail::tuple<T>)
                    result += "[";
                boost::mp11::mp_for_each<members<T>>([&](auto member) {
                    using Member = std::remove_cvref_t<decltype(T{}.*member.pointer)>;
                    result += std::format("{}:{},", typescript_detail::js_key<T>(member.name), layout_of<Member>());
                });
            }
            return result;
        }

        std::map<std::string, std::string> encoders_, decoders_, layouts_;
    };
} // namespace serakki::inline next
