#include "check.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/timing_wheel.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "kernel/types.hpp"

#include <string_view>
#include <vector>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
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

    std::vector<Slot> due;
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

static void test_skb2_roundtrip() {
    Skb2Writer w;
    w.begin_value();
    w.object(3);
    w.field("num", 42.5);
    w.field("flag", true);
    w.key("arr");
    w.array(2);
    w.str_val("hello");
    w.null_val();

    const std::string_view sv(reinterpret_cast<const char *>(w.bytes().data()), w.bytes().size());
    Skb2Doc doc(sv);
    const auto r = doc.root();
    NEON_CHECK(r.is_object() && r.size() == 3);
    NEON_CHECK(r.at("num").as_number() == 42.5);
    NEON_CHECK(r.at("flag").as_bool() == true);
    const auto a = r.at("arr");
    NEON_CHECK(a.is_array() && a.size() == 2);
    NEON_CHECK(a.elem(0).as_string() == "hello");
    NEON_CHECK(a.elem(1).is_null());
}

static void test_clock_and_counter() {
    auto c = Clock::admit(0.0);
    NEON_CHECK(c && c->units == 0);
    for (int i = 0; i < 38400; ++i) c = c->next_step();
    NEON_CHECK(c->units == 0);

    CounterBounds b{0, 1000, CounterBounds::kHasMin | CounterBounds::kHasMax};
    auto v = CounterVal::admit(5.0);
    auto d = CounterVal::admit(10.0);
    NEON_CHECK(v && d);
    NEON_CHECK(b.apply(*v, *d).units == 1000);
}

void test_kernel() {
    test_flat_map();
    test_small_vec();
    test_timing_wheel();
    test_skb2_roundtrip();
    test_clock_and_counter();
}
