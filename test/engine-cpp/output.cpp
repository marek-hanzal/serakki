#include "game_json/service/json_output.hpp"
#include "js_text/service/append_json_text.hpp"

#include <array>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
using namespace serakki;
using Json = nlohmann::ordered_json;
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

// JS callers cannot construct uint64_max or malformed UTF-8 bytes. Protect the
// native value kinds and raw Config/error text before the actual addon oracle.
void scalar_kinds_and_raw_text() {
    JsonOutput output;
    output.begin();
    output.character('[');
    output.unsigned_integer(std::numeric_limits<std::uint64_t>::max());
    output.character(',');
    output.signed_integer(std::numeric_limits<std::int64_t>::min());
    output.character(',');
    output.number(-0.0);
    output.character(',');
    output.number(std::numeric_limits<double>::denorm_min());
    output.character(',');
    output.number(std::numeric_limits<double>::max());
    output.character(']');
    require(output.view().starts_with("[18446744073709551615,-9223372036854775808,-0.0,"),
            "Native integer precision and floating negative zero must survive the wire");
    const auto values = Json::parse(output.view());
    require(values[0].is_number_unsigned() &&
                values[0].get<std::uint64_t>() == std::numeric_limits<std::uint64_t>::max() &&
                values[1].get<std::int64_t>() == std::numeric_limits<std::int64_t>::min() &&
                values[2].is_number_float() && std::signbit(values[2].get<double>()) &&
                values[3].get<double>() == std::numeric_limits<double>::denorm_min() &&
                values[4].get<double>() == std::numeric_limits<double>::max(),
            "Independent JSON admission must preserve every native numeric boundary");

    std::string text = "quote\" slash\\ controls\b\f\n\r\t";
    text.push_back('\0');
    text += " žluťoučký 😀";
    const Json source = {{text, text}, {"empty", ""}, {"null", nullptr}};
    output.begin();
    output.value(source);
    require(Json::parse(output.view()) == source,
            "Raw Config/error keys and values must preserve controls, NUL and Unicode");
    const std::array invalid{std::string("\xc0\xaf", 2), std::string("\xed\xa0\x80", 3),
                             std::string("\xf4\x90\x80\x80", 4), std::string("\xe2\x82", 2)};
    for (const auto &bytes : invalid) {
        for (const auto &raw : {Json{{bytes, "value"}}, Json{{"key", bytes}}}) {
            bool rejected = false;
            try {
                output.begin();
                output.value(raw);
            } catch (const std::invalid_argument &) {
                rejected = true;
            }
            require(rejected, "Every raw JSON key/value must reject invalid UTF-8");
        }
    }
    for (const auto &source_text : {std::string("a\"\n"), std::string(1024, 'x') + text}) {
        std::pmr::string alias(source_text, std::pmr::new_delete_resource());
        const std::string before(alias);
        append_json_text(alias, alias);
        require(Json::parse(std::string_view(alias).substr(before.size())) == before,
                "Escaping an aliased source must survive SSO and reallocation");
    }
}

void record_overwrites_and_deep_content() {
    JsonOutput output;
    for (const auto count : {std::size_t{8}, std::size_t{80}}) {
        std::vector<std::string> keys;
        keys.reserve(count);
        Json expected = Json::object();
        for (std::size_t index = 0; index < count; ++index) {
            keys.push_back(index % 7 == 0   ? "2"
                           : index % 5 == 0 ? "01"
                                            : "key:" + std::to_string(index));
            expected[keys.back()] = index;
        }
        output.begin();
        output.begin_record();
        for (const auto &key : keys)
            output.record_key(key);
        output.character('{');
        bool comma = false;
        for (const auto &row : output.record_rows()) {
            if (comma)
                output.character(',');
            comma = true;
            output.string(row.key);
            output.character(':');
            output.unsigned_integer(row.index);
        }
        output.character('}');
        output.finish_record();
        require(Json::parse(output.view()) == expected,
                "Small/large records must keep first key position and last value");
    }
    constexpr std::size_t depth = 4096;
    std::string source(depth, '[');
    source += "null";
    source.append(depth, ']');
    const auto deep = Json::parse(source);
    output.begin();
    output.value(deep);
    require(output.view() == source,
            "Admitted raw content must not acquire a recursive depth limit");
}

void warmed_output_and_completed_diagnostics() {
    JsonOutput output;
    const Json source = {{"payload", std::string(131072, 'x')}};
    output.begin();
    output.value(source);
    require(output.last_completed().bytes == 0,
            "Partial response must not replace completed diagnostics");
    output.complete();
    const auto first = output.last_completed();
    require(first.bytes == output.view().size() && first.capacity >= first.bytes &&
                first.growths > 0,
            "Completed output must report its actual byte buffer growth");
    output.begin();
    require(output.last_completed().bytes == first.bytes,
            "A new response must still describe the previous completed response");
    output.value(source);
    output.complete();
    require(output.last_completed().growths == 0 &&
                output.last_completed().capacity == first.capacity,
            "A warmed response must reuse the owned buffer without upstream growth");
    output.release();
    require(output.view().empty() && output.last_completed().bytes == 0,
            "Release must retire output and completed diagnostics");
    output.begin();
    output.raw("null");
    output.complete();
    require(output.last_completed().capacity < first.capacity &&
                output.last_completed().growths == 0,
            "Same-allocator empty swap must release capacity while preserving a usable owner");
}
} // namespace
void run_output_tests() {
    scalar_kinds_and_raw_text();
    record_overwrites_and_deep_content();
    warmed_output_and_completed_diagnostics();
}
