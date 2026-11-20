#include "random/service/random.hpp"
#include "support/check.hpp"

using namespace serakki::next;
using serakki::next::test::random_stream;
using serakki::next::test::require;

namespace {
    // The published xoshiro128** sequence for the state {1, 2, 3, 4}.
    void reference_stream() {
        constexpr std::array<std::uint32_t, 10> expected{
            11520, 0, 5927040, 70819200, 2031721883, 1637235492, 1287239034, 3734860849, 3729100597, 4258142804
        };
        Random random({1, 2, 3, 4});
        for (const auto value : expected)
            require(random.word() == value, "The gameplay stream left xoshiro128**");
    }

    // Skips are contract: a single choice and a certain or impossible chance never draw.
    void skips_consume_nothing() {
        Random random({1, 2, 3, 4});
        const auto before = random.words();
        require(random.integer(7, 7) == 7 && random.pick(1) == 0, "A single value must be chosen without a draw");
        require(random.chance(1) && !random.chance(0), "Certain and impossible chances must decide without a draw");
        require(random.words() == before, "A skipped draw consumed the stream");
        static_cast<void>(random.chance(0.5));
        require(random.words() != before, "An uncertain chance must draw");
    }

    // Draws stay in range for every span, including spans whose scaled draw rounds up.
    void integers_stay_in_range() {
        Random random({0x9e3779b9u, 0x7f4a7c15u, 0xf39cc060u, 0x5ced2a4bu});
        for (int round = 0; round < 20'000; ++round) {
            const auto minimum = random_stream()() % 1000;
            const auto span = round % 2 == 0 ? random_stream()() % 64 + 1 : random_stream()() % safe_integer / 2 + 1;
            const auto maximum = std::min(minimum + span - 1, safe_integer);
            const auto value = random.integer(minimum, maximum);
            require(value >= minimum && value <= maximum, "A random integer left its span");
        }
        Random top({0xffffffffu, 0xffffffffu, 0xffffffffu, 0xffffffffu});
        for (int round = 0; round < 1000; ++round)
            require(top.integer(0, safe_integer) <= safe_integer, "The widest span left its range");
        const auto fork = top.fork();
        require(fork.words() == top.words(), "A fork must continue the same stream");
    }
} // namespace

void run_random_tests() {
    reference_stream();
    skips_consume_nothing();
    integers_stay_in_range();
}
