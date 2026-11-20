#include "support/check.hpp"
#include "wire/fn/codec.hpp"

#include <bit>
#include <cmath>
#include <limits>

using namespace serakki::next;
using serakki::next::test::random_stream;
using serakki::next::test::require;

namespace {
    enum class Shape : std::uint8_t { square = 1, circle = 4 };
    BOOST_DESCRIBE_ENUM(Shape, square, circle)

    struct Point {
        std::uint8_t x = 0, y = 0;
        friend bool operator==(const Point &, const Point &) = default;
    };
    BOOST_DESCRIBE_STRUCT(Point, (), (x, y))

    struct Sample {
        bool flag = false;
        Shape shape = Shape::square;
        std::uint32_t small = 0;
        std::uint64_t identity = 0;
        std::int32_t delta = 0;
        double ratio = 0;
        std::string label;
        std::optional<Point> point;
        std::vector<Point> path;
        std::array<std::uint16_t, 3> triple{};
        std::variant<std::monostate, Point, std::string> choice;
        Keyed<std::uint32_t, std::int64_t> counters;
        friend bool operator==(const Sample &, const Sample &) = default;
    };
    BOOST_DESCRIBE_STRUCT(
        Sample,
        (),
        (flag, shape, small, identity, delta, ratio, label, point, path, triple, choice, counters)
    )

    Sample random_sample() {
        auto &stream = random_stream();
        const auto pick = [&](std::uint64_t bound) { return stream() % bound; };
        Sample value;
        value.flag = pick(2) == 1;
        value.shape = pick(2) == 0 ? Shape::square : Shape::circle;
        value.small = static_cast<std::uint32_t>(stream() >> pick(33));
        value.identity = stream() >> pick(64);
        value.delta = static_cast<std::int32_t>(stream());
        value.ratio = std::ldexp(static_cast<double>(stream() >> 11), -static_cast<int>(pick(80))) *
                      (pick(2) == 0 ? 1 : -1);
        for (auto count = pick(12); count-- > 0;)
            value.label.push_back(static_cast<char>('a' + pick(26)));
        if (pick(2) == 0)
            value.label += "\xc5\xa1\xe2\x82\xac\xf0\x9f\x8e\xb2";
        if (pick(2) == 0)
            value.point = Point{static_cast<std::uint8_t>(pick(64)), static_cast<std::uint8_t>(pick(64))};
        for (auto count = pick(6); count-- > 0;)
            value.path.push_back({static_cast<std::uint8_t>(pick(256)), static_cast<std::uint8_t>(pick(256))});
        for (auto &entry : value.triple)
            entry = static_cast<std::uint16_t>(pick(65536));
        switch (pick(3)) {
        case 1:
            value.choice = Point{1, 2};
            break;
        case 2:
            value.choice = std::string("x");
            break;
        default:
            break;
        }
        for (auto count = pick(4); count-- > 0;)
            value.counters.entries.emplace_back(static_cast<std::uint32_t>(stream()), static_cast<std::int64_t>(stream()));
        return value;
    }

    template <class T> bool decodes(std::span<const std::byte> bytes, T &value) {
        Reader input(bytes);
        decode(input, value);
        return input.complete();
    }

    std::vector<std::byte> bytes(std::initializer_list<int> values) {
        std::vector<std::byte> result;
        for (const auto value : values)
            result.push_back(std::byte{static_cast<std::uint8_t>(value)});
        return result;
    }

    // Round trip is exact and canonical: the same value always yields the same bytes.
    void round_trip() {
        Writer output, again;
        for (int iteration = 0; iteration < 20000; ++iteration) {
            const auto value = random_sample();
            output.clear();
            encode(output, value);
            Sample decoded;
            require(decodes(output.bytes(), decoded), "A canonical encoding was refused by its own decoder");
            require(decoded == value, "SKB3 round trip changed a value");
            again.clear();
            encode(again, decoded);
            require(
                again.bytes().size() == output.bytes().size() &&
                    std::equal(again.bytes().begin(), again.bytes().end(), output.bytes().begin()),
                "SKB3 encoding is not canonical"
            );
        }
    }

    // Integer extremes survive the varint and zigzag encodings.
    void integer_extremes() {
        Writer output;
        for (const std::uint64_t value : {0ULL, 1ULL, 127ULL, 128ULL, 16383ULL, 16384ULL, ~0ULL}) {
            output.clear();
            encode(output, value);
            std::uint64_t decoded = 1;
            require(decodes(output.bytes(), decoded) && decoded == value, "Unsigned varint extreme changed");
        }
        for (const std::int64_t value :
             {std::numeric_limits<std::int64_t>::min(), std::int64_t{-1}, std::int64_t{0},
              std::numeric_limits<std::int64_t>::max()}) {
            output.clear();
            encode(output, value);
            std::int64_t decoded = 1;
            require(decodes(output.bytes(), decoded) && decoded == value, "Zigzag extreme changed");
        }
        output.clear();
        encode(output, -0.0);
        double zero = 1;
        require(decodes(output.bytes(), zero) && !std::signbit(zero), "Negative zero reached the wire");
    }

    // Whole hundredths take a short varint and read back exactly; any other finite
    // value keeps its bits behind the tag.
    void decimal_reals() {
        Writer output;
        for (const double value : {0.0, 0.1, 0.29, -2.5, 1234.56, -0.01, 1e12, 1.0 / 3.0, 1e17, 1e-300, -7.123}) {
            output.clear();
            encode(output, value);
            const bool whole = std::round(value * 100.0) / 100.0 == value && std::abs(value) < 1e12 + 1;
            require(whole ? output.bytes().size() < 9 : output.bytes().size() == 9, "An f64 took the wrong form");
            double decoded = 0;
            require(decodes(output.bytes(), decoded) &&
                        std::bit_cast<std::uint64_t>(decoded) == std::bit_cast<std::uint64_t>(value),
                    "An f64 changed on the wire");
        }
    }

    // Every non-canonical or malformed input fails at the boundary.
    void malformed_inputs() {
        std::uint64_t number = 0;
        require(!decodes(bytes({0x80}), number), "Truncated varint was admitted");
        require(!decodes(bytes({0x80, 0x00}), number), "Non-minimal varint was admitted");
        require(
            !decodes(bytes({0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x02}), number),
            "Varint above 64 bits was admitted"
        );
        require(!decodes(bytes({0x01, 0x00}), number), "Trailing bytes were admitted");
        std::uint8_t narrow = 0;
        require(!decodes(bytes({0x80, 0x02}), narrow), "Out-of-range narrow integer was admitted");
        bool flag = false;
        require(!decodes(bytes({0x02}), flag), "Non-boolean byte was admitted as bool");
        Shape shape = Shape::square;
        require(!decodes(bytes({0x02}), shape), "Undescribed enumerator was admitted");
        double real = 0;
        require(!decodes(bytes({1, 0, 0, 0, 0, 0, 0, 0xf0, 0x7f}), real), "Infinity was admitted");
        require(!decodes(bytes({1, 0, 0, 0, 0, 0, 0, 0, 0x80}), real), "Negative zero was admitted");
        require(!decodes(bytes({1, 0, 0, 0, 0, 0, 0, 0xe0, 0x3f}), real), "The long form of 0.5 was admitted");
        require(!decodes(bytes({3, 0, 0, 0, 0, 0, 0, 0xe0, 0x3f}), real), "An unknown f64 tag was admitted");
        require(!decodes(bytes({0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x20}), real),
                "Hundredths beyond their bound were admitted");
        std::string text;
        require(!decodes(bytes({0x02, 0xc0, 0x80}), text), "Overlong UTF-8 was admitted");
        require(!decodes(bytes({0x03, 0xed, 0xa0, 0x80}), text), "UTF-16 surrogate was admitted");
        require(!decodes(bytes({0x05, 'a'}), text), "Text longer than its input was admitted");
        std::vector<Point> points;
        require(!decodes(bytes({0x7f, 0x01, 0x02}), points), "A count beyond the remaining bytes was admitted");
        std::variant<std::monostate, Point> choice;
        require(!decodes(bytes({0x02}), choice), "Unknown variant index was admitted");
    }
} // namespace

void run_wire_tests() {
    round_trip();
    integer_extremes();
    decimal_reals();
    malformed_inputs();
}
