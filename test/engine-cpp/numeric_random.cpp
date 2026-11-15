#include "counter/schema/counter.hpp"
#include "game_random/service/seeded_random.hpp"
#include "game_time/schema/game_time.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>

namespace {

using namespace serakki;

void require(bool condition, std::string_view message) {
    if (!condition)
        throw std::runtime_error(std::string{message});
}

CounterNumber counter(double value) {
    auto result = CounterNumber::from_number(value);
    if (!result)
        throw std::runtime_error("Native numeric fixture requires an admitted Counter");
    return *result;
}

GameTime time(double minutes) {
    auto result = GameTime::from_minutes(minutes);
    if (!result)
        throw std::runtime_error("Native numeric fixture requires admitted GameTime");
    return *result;
}

// The C++ admission path must retain JS half-ties, raw-bound rejection and midnight wrap.
void canonical_numeric_admission() {
    require(counter(0.005).hundredths() == 1 && counter(-0.005).hundredths() == 0,
            "Counter rounding must send both half ties toward positive infinity");
    require(counter(std::nextafter(0.005, 0.0)).hundredths() == 0,
            "value below a half must not round early through addition");
    require(std::bit_cast<std::uint64_t>(counter(-0.0).number()) == 0,
            "canonical Counter zero must be positive");
    require(counter(1'000'000.0).hundredths() == 100'000'000 &&
                counter(-1'000'000.0).hundredths() == -100'000'000,
            "technical endpoints must remain admitted");
    require(!CounterNumber::from_number(
                std::nextafter(1'000'000.0, std::numeric_limits<double>::infinity())) &&
                !CounterNumber::from_number(std::numeric_limits<double>::quiet_NaN()) &&
                !CounterNumber::from_hundredths(std::numeric_limits<std::int64_t>::max()),
            "raw input must be rejected before canonical rounding or narrowing");
    require(CounterState{counter(2), counter(0), counter(3)}.is_valid() &&
                !CounterState{counter(2), counter(3), counter(4)}.is_valid() &&
                !CounterState{counter(2), std::nullopt, std::nullopt}.is_valid(),
            "saved Counter bounds must contain the value and have an actual endpoint");

    require(time(1439.99999).units() == 0 && time(0).advance_step().units() == 375,
            "rounded midnight and the fixed step must use integer time units");
    require(!GameTime::from_minutes(-0.000001) && !GameTime::from_minutes(1440) &&
                !GameTime::from_minutes(std::numeric_limits<double>::infinity()) &&
                !GameTime::from_units(14'400'000),
            "clock admission must reject raw out-of-day or noncanonical unit values");
    auto clock = time(720);
    for (int step = 0; step < 38'400; ++step)
        clock = clock.advance_step();
    require(clock == time(720), "a full fixed-step day must not accumulate clock drift");
}

// Published rand_xoshiro reference vectors for official xoshiro128** 1.1 [1,2,3,4].
// https://github.com/rust-random/rngs/blob/master/rand_xoshiro/src/xoshiro128starstar.rs
void world_stream() {
    constexpr std::array<std::uint32_t, 10> expected{11520,      0,          5927040,    70819200,
                                                     2031721883, 1637235492, 1287239034, 3734860849,
                                                     3729100597, 4258142804};
    SeededRandom stream({1, 2, 3, 4});
    const auto retained = stream;
    for (const auto word : expected)
        require(stream.next_u32() == word, "Published xoshiro stream mismatch");
    auto candidate = retained;
    require(candidate.next_f64() == 11520.0 / 4294967296.0,
            "Float draw must consume exactly one u32");
    require(candidate.next_u32() == 0, "Float draw consumed more than one word");
    candidate = retained;
    require(candidate.next_integer(7, 7) == 7 && candidate.next_integer(7, 8, true) == 7 &&
                candidate == retained,
            "Singleton integer ranges must not consume entropy");
    bool rejected = false;
    try {
        static_cast<void>(candidate.next_integer(0, 9007199254740991ULL));
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    require(rejected && candidate == retained, "Invalid integer span consumed entropy");
    for (const auto upper : std::array{1.0, -1.0, 0.0}) {
        const auto lower = std::nextafter(upper, -std::numeric_limits<double>::infinity());
        auto bounded = retained;
        require(bounded.next_between(lower, upper) == lower,
                "Float range escaped its half-open endpoint");
    }
    rejected = false;
    try {
        static_cast<void>(SeededRandom({0, 0, 0, 0}));
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    require(rejected, "All-zero random state must be rejected");
    require(sizeof(SeededRandom) == 16, "Random candidate must be four inline u32 words");
}
} // namespace
void run_numeric_random_tests() {
    canonical_numeric_admission();
    world_stream();
}
