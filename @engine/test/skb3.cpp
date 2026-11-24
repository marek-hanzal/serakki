#include "check.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "integer/constant/max_safe.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"

#include <array>
#include <cstdint>
#include <span>
#include <string>
#include <string_view>

namespace wire = serakki::skb3;

using serakki::integer::kMaxSafe;

void test_skb3_roundtrip() {
    // Tagged value roundtrip
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::value);
    wire::fixture::object(w, 4);
    constexpr auto max_integer = static_cast<std::int64_t>(kMaxSafe);
    wire::fixture::field(w, "min", -max_integer);
    wire::fixture::field(w, "max", max_integer);
    wire::fixture::field(w, "flag", true);
    wire::writer::text(w, "arr");
    wire::fixture::array(w, 2);
    wire::fixture::string(w, "hello");
    wire::fixture::null(w);

    wire::tree::Tree tree;
    wire::fixture::parse(tree, wire::writer::bytes(w));
    const auto r = wire::tree::root(tree);
    ENGINE_CHECK(wire::value::is_object(r) && wire::value::size(r) == 4);
    ENGINE_CHECK(wire::value::integer(wire::value::at(r, "min")) == -max_integer);
    ENGINE_CHECK(wire::value::integer(wire::value::at(r, "max")) == max_integer);
    ENGINE_CHECK(wire::value::boolean(wire::value::at(r, "flag")) == true);
    const auto a = wire::value::at(r, "arr");
    ENGINE_CHECK(wire::value::is_array(a) && wire::value::size(a) == 2);
    ENGINE_CHECK(wire::value::text(wire::value::element(a, 0)) == "hello");
    ENGINE_CHECK(wire::value::is_null(wire::value::element(a, 1)));

    serakki::skb3::Writer p;
    wire::writer::begin(p, serakki::skb3::message::Kind::value);
    wire::writer::varint(p, 0);
    wire::writer::varint(p, kMaxSafe);
    wire::writer::zigzag(p, -1234567);

    auto pr = wire::reader::open(wire::writer::bytes(p));
    wire::reader::header(pr, serakki::skb3::message::Kind::value);
    ENGINE_CHECK(wire::reader::varint(pr) == 0);
    ENGINE_CHECK(wire::reader::safe_int(pr, true) == kMaxSafe);
    ENGINE_CHECK(wire::reader::zigzag(pr) == -1234567);
    ENGINE_CHECK(wire::reader::complete(pr));

    // Non-minimal varint must fail
    const std::array<std::uint8_t, 2> non_min_varint{0x80, 0x00};
    auto nmv = wire::reader::open(non_min_varint);
    (void)wire::reader::varint(nmv);
    ENGINE_CHECK(nmv.failed);
}

void test_skb3_tagged_admission() {
    using namespace std::string_view_literals;
    const std::array malformed{
        "\x03"sv,                                 // unknown tag
        "\x07\x80\x00"sv,                         // non-minimal integer
        "\x07\x80\x80\x80\x80\x80\x80\x80\x20"sv, // 2^53
        "\x07\xff\xff\xff\xff\xff\xff\xff\x1f"sv, // -2^53
        "\x04\x02\xc0\xaf"sv,                     // overlong UTF-8
        "\x04\x03\xed\xa0\x80"sv,                 // encoded surrogate
        "\x04\x04\xf4\x90\x80\x80"sv,             // code point above U+10FFFF
        "\x06\x01\x02\xc0\xaf\x00"sv,             // overlong UTF-8 object key
        "\x05\xff\xff\xff\xff\x0f"sv,             // array count beyond remaining input
    };
    serakki::skb3::Writer writer;
    wire::tree::Tree tree;
    for (const auto payload : malformed) {
        wire::writer::begin(writer, serakki::skb3::message::Kind::value);
        for (const char byte : payload) {
            wire::writer::u8(writer, static_cast<std::uint8_t>(byte));
        }
        try {
            wire::fixture::parse(tree, wire::writer::bytes(writer));
            ENGINE_CHECK(false);
        } catch (const serakki::error::Failure &failure) {
            ENGINE_CHECK(failure.code == serakki::error::WireErrorCode::invalid_message);
        }
    }
    constexpr int depth = 8000;
    wire::writer::begin(writer, serakki::skb3::message::Kind::value);
    for (int level = 0; level < depth; ++level) {
        wire::fixture::array(writer, 1);
    }
    wire::fixture::null(writer);
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    auto value = wire::tree::root(tree);
    for (int level = 0; level < depth; ++level) {
        ENGINE_CHECK(wire::value::is_array(value) && wire::value::size(value) == 1);
        value = wire::value::element(value, 0);
    }
    ENGINE_CHECK(wire::value::is_null(value));
}
