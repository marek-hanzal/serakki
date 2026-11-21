#include "check.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_reader.hpp"
#include "protocol/skb3_writer.hpp"
#include "slot/schema/slot_vector.hpp"

#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <utility>

using namespace neon;

static void test_flat_map() {
    FlatMap<std::uint64_t, std::uint32_t> m;
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        NEON_CHECK(m.insert_or_assign(i * 17, static_cast<std::uint32_t>(i)));
    }
    NEON_CHECK(m.size() == 2000);
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        auto *p = m.find(i * 17);
        NEON_CHECK(p && *p == i);
    }
    for (std::uint64_t i = 1; i <= 2000; i += 2) {
        NEON_CHECK(m.erase(i * 17));
    }
    NEON_CHECK(m.size() == 1000);
    for (std::uint64_t i = 1; i <= 2000; ++i) {
        auto *p = m.find(i * 17);
        if (i % 2 == 1)
            NEON_CHECK(p == nullptr);
        else
            NEON_CHECK(p && *p == i);
    }
}

static void test_small_vec() {
    SmallVec<std::uint64_t, 2> v;
    NEON_CHECK(v.empty());
    v.push_back(10);
    v.push_back(20);
    NEON_CHECK(v.size() == 2 && v[0] == 10 && v[1] == 20);
    v.push_back(30); // spills to heap
    NEON_CHECK(v.size() == 3 && v[0] == 10 && v[1] == 20 && v[2] == 30);
    v.insert_at(1, 15);
    NEON_CHECK(v.size() == 4 && v[0] == 10 && v[1] == 15 && v[2] == 20 && v[3] == 30);
    v.erase_at(2);
    NEON_CHECK(v.size() == 3 && v[0] == 10 && v[1] == 15 && v[2] == 30);
    auto copy = v;
    NEON_CHECK(copy.size() == 3 && copy[2] == 30);
    auto moved = std::move(copy);
    NEON_CHECK(moved.size() == 3 && moved[1] == 15 && copy.empty());
}

static void test_timing_wheel() {
    TimingWheel w;
    w.insert(0, 100);
    w.insert(1, 250);
    w.insert(2, 60000);
    w.insert(3, 0);

    serakki::slot::SlotVector due;
    w.collect_due(100, due);
    NEON_CHECK(due.size() == 2); // slots 0 and 3
    w.rekey(0, 300);
    w.erase(3);

    w.collect_due(200, due);
    NEON_CHECK(due.empty());

    w.collect_due(300, due);
    NEON_CHECK(due.size() == 2); // slots 1 (250) and 0 (300)
    w.rekey(1, 500);
    w.erase(0);

    w.collect_due(60000, due);
    NEON_CHECK(due.size() == 2); // slots 1 (500) and 2 (60000)
    w.reset_horizon(0);
    w.collect_due(500, due);
    NEON_CHECK(due.size() == 1 && due[0] == 1);
}

static void test_skb3_roundtrip() {
    // Tagged value roundtrip
    Skb3Writer w;
    w.begin(skb3::MessageKind::value);
    w.val_object(4);
    constexpr auto max_integer = static_cast<std::int64_t>(kMaxSafeInt);
    w.val_field("min", -max_integer);
    w.val_field("max", max_integer);
    w.val_field("flag", true);
    w.val_key("arr");
    w.val_array(2);
    w.val_str("hello");
    w.val_null();

    const std::string_view sv(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size());
    Skb3Doc doc;
    doc.parse_standalone(sv);
    const auto r = doc.root();
    NEON_CHECK(r.is_object() && r.size() == 4);
    NEON_CHECK(r.at("min").as_integer() == -max_integer);
    NEON_CHECK(r.at("max").as_integer() == max_integer);
    NEON_CHECK(r.at("flag").as_bool() == true);
    const auto a = r.at("arr");
    NEON_CHECK(a.is_array() && a.size() == 2);
    NEON_CHECK(a.elem(0).as_string() == "hello");
    NEON_CHECK(a.elem(1).is_null());

    // Compact f64 (short hundredths, -0.0 normalization, and long IEEE 754) + varint/zigzag
    Skb3Writer p;
    p.begin(skb3::MessageKind::value);
    p.varint(0);
    p.varint(kMaxSafeInt);
    p.zigzag(-1234567);
    p.f64(0.0);
    p.f64(-0.0);
    p.f64(-1.25);
    p.f64(0.125); // 3 decimal places -> long form
    p.hundredths_i64(4250); // 42.5 in pure integer path

    Skb3Reader pr(p.bytes());
    pr.read_header(skb3::MessageKind::value);
    NEON_CHECK(pr.varint() == 0);
    NEON_CHECK(pr.safe_int(true) == kMaxSafeInt);
    NEON_CHECK(pr.zigzag() == -1234567);
    const double z1 = pr.f64();
    const double z2 = pr.f64();
    NEON_CHECK(z1 == 0.0 && !std::signbit(z1));
    NEON_CHECK(z2 == 0.0 && !std::signbit(z2));
    NEON_CHECK(pr.f64() == -1.25);
    NEON_CHECK(pr.f64() == 0.125);
    NEON_CHECK(pr.f64() == 42.5);
    NEON_CHECK(pr.complete());

    // Non-minimal varint must fail
    const std::array<std::uint8_t, 2> non_min_varint{0x80, 0x00};
    Skb3Reader nmv(non_min_varint);
    (void)nmv.varint();
    NEON_CHECK(nmv.failed());

    auto write_long_f64 = [](double d) {
        Skb3Writer b;
        b.u8(1);
        const auto bits = std::bit_cast<std::uint64_t>(d);
        for (int i = 0; i < 8; ++i) b.u8(static_cast<std::uint8_t>((bits >> (i * 8)) & 0xFFU));
        return b;
    };
    /*
     * Long f64 permits finite nonzero values that need more than hundredths.
     * Canonical hundredths, signed zero and nonfinite values fail admission.
     */
    for (const double invalid : std::array{
             1.5, -0.0, std::numeric_limits<double>::quiet_NaN(),
             std::numeric_limits<double>::infinity(), -std::numeric_limits<double>::infinity()}) {
        const auto bytes = write_long_f64(invalid);
        Skb3Reader reader(bytes.bytes());
        (void)reader.f64();
        NEON_CHECK(reader.failed());
    }
}

static void test_clock_and_counter() {
    auto c = Clock::admit_integer(0);
    NEON_CHECK(c && c->milliseconds == 0);
    NEON_CHECK(c->next_step().milliseconds == 2'250);
    NEON_CHECK(!Clock::admit_integer(-1));
    NEON_CHECK(!Clock::admit_integer(Clock::kDayMs));
    for (int i = 0; i < 38400; ++i) c = c->next_step();
    NEON_CHECK(c->milliseconds == 0);

    CounterBounds b{-2, 10, CounterBounds::kHasMin | CounterBounds::kHasMax};
    auto v = CounterVal::admit_integer(5);
    auto d = CounterVal::admit_integer(10);
    NEON_CHECK(v && v->units == 5 && d);
    NEON_CHECK(!CounterVal::admit_integer(CounterVal::kMaxAbs + 1));
    NEON_CHECK(b.apply(*v, *d).units == 10);
    NEON_CHECK(b.apply(*v, CounterVal{-10}).units == -2);

    constexpr CounterVal ceiling{CounterVal::kMaxAbs};
    constexpr CounterVal floor{-CounterVal::kMaxAbs};
    constexpr CounterBounds only_min{-2, 0, CounterBounds::kHasMin};
    constexpr CounterBounds only_max{0, 10, CounterBounds::kHasMax};
    NEON_CHECK(only_min.apply(ceiling, CounterVal{1}) == ceiling);
    NEON_CHECK(only_max.apply(floor, CounterVal{-1}) == floor);
    constexpr CounterBounds inverted{4, 2, CounterBounds::kHasMin | CounterBounds::kHasMax};
    NEON_CHECK(inverted.apply(*v, CounterVal{-10}).units == 2);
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
    Skb3Writer writer;
    Skb3Doc document;
    for (const auto payload : malformed) {
        writer.begin(skb3::MessageKind::value);
        for (const char byte : payload) writer.u8(static_cast<std::uint8_t>(byte));
        try {
            document.parse_standalone({reinterpret_cast<const char *>(writer.bytes().data()), writer.size()});
            NEON_CHECK(false);
        } catch (const Failure &failure) {
            NEON_CHECK(failure.wire_code() == WireErrorCode::invalid_message);
        }
    }

    constexpr int depth = 8000;
    writer.begin(skb3::MessageKind::value);
    for (int level = 0; level < depth; ++level) writer.val_array(1);
    writer.val_null();
    document.parse_standalone({reinterpret_cast<const char *>(writer.bytes().data()), writer.size()});
    auto value = document.root();
    for (int level = 0; level < depth; ++level) {
        NEON_CHECK(value.is_array() && value.size() == 1);
        value = value.elem(0);
    }
    NEON_CHECK(value.is_null());
}

void test_kernel() {
    test_flat_map();
    test_small_vec();
    test_timing_wheel();
    test_skb3_roundtrip();
    test_skb3_tagged_admission();
    test_clock_and_counter();
}
