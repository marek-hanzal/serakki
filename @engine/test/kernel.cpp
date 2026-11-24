#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-message/schema/kind.hpp"
#include "check.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/fn/step.hpp"
#include "clock/schema/clock.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/constant/max_magnitude.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/adjust.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/fn/find.hpp"
#include "flat-map/schema/map.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "timing-wheel/fn/reset_horizon.hpp"
#include "timing-wheel/schema/wheel.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot_vector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace wire = serakki::skb3;
namespace flat_map = serakki::flat_map;
namespace counter = serakki::counter;
using namespace neon;

static void test_flat_map() {
    flat_map::Map<std::uint64_t, std::uint32_t> map;
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        NEON_CHECK(flat_map::insert_or_assign(map, index * 17, static_cast<std::uint32_t>(index)));
    }
    NEON_CHECK(map.entry_count == 2000);
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        auto *value = flat_map::find(map, index * 17);
        NEON_CHECK(value && *value == index);
    }
    for (std::uint64_t index = 1; index <= 2000; index += 2) {
        NEON_CHECK(flat_map::erase(map, index * 17));
    }
    NEON_CHECK(map.entry_count == 1000);
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        auto *value = flat_map::find(map, index * 17);
        if (index % 2 == 1)
            NEON_CHECK(value == nullptr);
        else
            NEON_CHECK(value && *value == index);
    }
}

static void test_vector() {
    serakki::vector::Vector<std::uint64_t, 2> values;
    NEON_CHECK(values.size == 0);
    serakki::vector::push_back(values, 10);
    serakki::vector::push_back(values, 20);
    NEON_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 20U}));
    serakki::vector::push_back(values, 30);
    NEON_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 20U, 30U}));
    serakki::vector::insert(values, 1, 15);
    NEON_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 15U, 20U, 30U}));
    serakki::vector::erase(values, 2);
    NEON_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 15U, 30U}));
    auto copy = values;
    NEON_CHECK(std::ranges::equal(serakki::vector::view(copy), std::array{10U, 15U, 30U}));
    auto moved = std::move(copy);
    NEON_CHECK(copy.size == 0 && std::ranges::equal(serakki::vector::view(moved), std::array{10U, 15U, 30U}));
}

static void test_timing_wheel() {
    using serakki::slot::SlotVector;

    namespace timing_wheel = serakki::timing::wheel;
    timing_wheel::Wheel wheel;
    timing_wheel::insert(wheel, 0, 100);
    timing_wheel::insert(wheel, 1, 250);
    timing_wheel::insert(wheel, 2, 60000);
    timing_wheel::insert(wheel, 3, 0);
    timing_wheel::insert(wheel, 4, 99);
    timing_wheel::insert(wheel, 5, 101);

    SlotVector due;
    timing_wheel::collect(wheel, 99, due);
    NEON_CHECK(due == SlotVector{3});
    timing_wheel::collect(wheel, 100, due);
    NEON_CHECK((due == SlotVector{3, 0, 4}));
    timing_wheel::rekey(wheel, 0, 300);
    timing_wheel::erase(wheel, 3);
    timing_wheel::erase(wheel, 4);

    timing_wheel::collect(wheel, 200, due);
    NEON_CHECK(due == SlotVector{5});
    timing_wheel::erase(wheel, 5);

    timing_wheel::collect(wheel, 300, due);
    NEON_CHECK((due == SlotVector{1, 0}));
    timing_wheel::rekey(wheel, 1, 500);
    timing_wheel::erase(wheel, 0);

    timing_wheel::collect(wheel, 60000, due);
    NEON_CHECK((due == SlotVector{1, 2}));
    timing_wheel::reset_horizon(wheel, 0);
    timing_wheel::collect(wheel, 500, due);
    NEON_CHECK(due == SlotVector{1});
}

static void test_skb3_roundtrip() {
    // Tagged value roundtrip
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::value);
    wire::fixture::object(w, 4);
    constexpr auto max_integer = static_cast<std::int64_t>(kMaxSafeInt);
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
    NEON_CHECK(wire::value::is_object(r) && wire::value::size(r) == 4);
    NEON_CHECK(wire::value::integer(wire::value::at(r, "min")) == -max_integer);
    NEON_CHECK(wire::value::integer(wire::value::at(r, "max")) == max_integer);
    NEON_CHECK(wire::value::boolean(wire::value::at(r, "flag")) == true);
    const auto a = wire::value::at(r, "arr");
    NEON_CHECK(wire::value::is_array(a) && wire::value::size(a) == 2);
    NEON_CHECK(wire::value::text(wire::value::element(a, 0)) == "hello");
    NEON_CHECK(wire::value::is_null(wire::value::element(a, 1)));

    serakki::skb3::Writer p;
    wire::writer::begin(p, serakki::skb3::message::Kind::value);
    wire::writer::varint(p, 0);
    wire::writer::varint(p, kMaxSafeInt);
    wire::writer::zigzag(p, -1234567);

    auto pr = wire::reader::open(wire::writer::bytes(p));
    wire::reader::header(pr, serakki::skb3::message::Kind::value);
    NEON_CHECK(wire::reader::varint(pr) == 0);
    NEON_CHECK(wire::reader::safe_int(pr, true) == kMaxSafeInt);
    NEON_CHECK(wire::reader::zigzag(pr) == -1234567);
    NEON_CHECK(wire::reader::complete(pr));

    // Non-minimal varint must fail
    const std::array<std::uint8_t, 2> non_min_varint{0x80, 0x00};
    auto nmv = wire::reader::open(non_min_varint);
    (void)wire::reader::varint(nmv);
    NEON_CHECK(nmv.failed);
}

static void test_clock_and_counter() {
    auto time = serakki::clock::admit(0);
    NEON_CHECK(time && time->milliseconds == 0);
    NEON_CHECK(serakki::clock::step(*time).milliseconds == 2'250);
    NEON_CHECK(!serakki::clock::admit(-1));
    NEON_CHECK(!serakki::clock::admit(serakki::clock::kDayMs));
    for (int i = 0; i < 38400; ++i) time = serakki::clock::step(*time);
    NEON_CHECK(time->milliseconds == 0);

    constexpr counter::Bounds bounds{-2, 10, counter::kHasMin | counter::kHasMax};
    const auto value = counter::admit(5);
    const auto delta = counter::admit(10);
    NEON_CHECK(value && value->units == 5 && delta);
    NEON_CHECK(!counter::admit(counter::kMaxMagnitude + 1));
    NEON_CHECK(counter::adjust(bounds, *value, *delta).units == 10);
    NEON_CHECK(counter::adjust(bounds, *value, counter::Value{-10}).units == -2);

    constexpr counter::Value ceiling{counter::kMaxMagnitude};
    constexpr counter::Value floor{-counter::kMaxMagnitude};
    constexpr counter::Bounds only_min{-2, 0, counter::kHasMin};
    constexpr counter::Bounds only_max{0, 10, counter::kHasMax};
    NEON_CHECK(counter::adjust(only_min, ceiling, counter::Value{1}) == ceiling);
    NEON_CHECK(counter::adjust(only_max, floor, counter::Value{-1}) == floor);
    constexpr counter::Bounds inverted{4, 2, counter::kHasMin | counter::kHasMax};
    NEON_CHECK(counter::adjust(inverted, *value, counter::Value{-10}).units == 2);
}

static void test_skb3_tagged_admission() {
    using namespace std::string_view_literals;
    const std::array malformed{
        "\x03"sv,                                    // unknown tag
        "\x07\x80\x00"sv,                            // non-minimal integer
        "\x07\x80\x80\x80\x80\x80\x80\x80\x20"sv,    // 2^53
        "\x07\xff\xff\xff\xff\xff\xff\xff\x1f"sv,    // -2^53
        "\x04\x02\xc0\xaf"sv,                        // overlong UTF-8
        "\x04\x03\xed\xa0\x80"sv,                    // encoded surrogate
        "\x04\x04\xf4\x90\x80\x80"sv,                // code point above U+10FFFF
        "\x06\x01\x02\xc0\xaf\x00"sv,                // overlong UTF-8 object key
        "\x05\xff\xff\xff\xff\x0f"sv,                // array count beyond remaining input
    };
    serakki::skb3::Writer writer;
    wire::tree::Tree tree;
    for (const auto payload : malformed) {
        wire::writer::begin(writer, serakki::skb3::message::Kind::value);
        for (const char byte : payload) wire::writer::u8(writer, static_cast<std::uint8_t>(byte));
        try {
            wire::fixture::parse(tree, wire::writer::bytes(writer));
            NEON_CHECK(false);
        } catch (const serakki::error::Failure &failure) {
            NEON_CHECK(failure.code == serakki::error::WireErrorCode::invalid_message);
        }
    }
    constexpr int depth = 8000;
    wire::writer::begin(writer, serakki::skb3::message::Kind::value);
    for (int level = 0; level < depth; ++level) wire::fixture::array(writer, 1);
    wire::fixture::null(writer);
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    auto value = wire::tree::root(tree);
    for (int level = 0; level < depth; ++level) {
        NEON_CHECK(wire::value::is_array(value) && wire::value::size(value) == 1);
        value = wire::value::element(value, 0);
    }
    NEON_CHECK(wire::value::is_null(value));
}

void test_kernel() {
    test_flat_map();
    test_vector();
    test_timing_wheel();
    test_skb3_roundtrip();
    test_skb3_tagged_admission();
    test_clock_and_counter();
}
