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

// These actual Effect vectors also cover UTF-8 seed words and the 256-word refill.
void seeded_stream_and_retained_predecessor() {
    const std::array<std::string_view, 2> seeds{"example", "Žluťoučký🌕"};
    const std::array<std::array<std::uint64_t, 5>, 2> expected{{
        {0x3fc4e9a4f2e28868ULL, 0x3fe619cff67068a3ULL, 0x3feafa1125811102ULL, 0x3fef7e1052f7322eULL,
         0x3fe73a1b961b268aULL},
        {0x3fdfc31596ea0ceeULL, 0x3fd0cdb7a2b05260ULL, 0x3fc47e75bce17880ULL, 0x3fad1baee8ece8e0ULL,
         0x3fecb4ae1e826d61ULL},
    }};
    const std::array<std::size_t, 5> observations{0, 1, 127, 128, 129};
    CountingMemoryResource upstream;
    {
        auto memory = std::make_shared<RuntimeMemory>(&upstream);
        for (std::size_t seed = 0; seed < seeds.size(); ++seed) {
            SeededRandom stream{seeds[seed], memory};
            auto candidate = stream;
            std::size_t observation = 0;
            for (std::size_t ordinal = 0; ordinal < 130; ++ordinal) {
                const auto draw = candidate.next_f64();
                if (observation < observations.size() && ordinal == observations[observation]) {
                    require(std::bit_cast<std::uint64_t>(draw) == expected[seed][observation],
                            "C++ ISAAC must match Effect's exact double bits");
                    ++observation;
                }
            }
            require(std::bit_cast<std::uint64_t>(stream.next_f64()) == expected[seed][0],
                    "candidate draws must not consume retained predecessor entropy");
            const auto allocations = memory->requests().allocations;
            for (int draw = 0; draw < 2000; ++draw)
                static_cast<void>(candidate.next_f64());
            require(memory->requests().allocations == allocations,
                    "a uniquely owned stream must refill without allocating or copying state");
        }

        for (double upper : std::array{1.0, -1.0, 0.0}) {
            const double lower = std::nextafter(upper, -std::numeric_limits<double>::infinity());
            SeededRandom range{"example", memory};
            static_cast<void>(range.next_f64());
            require(range.next_between(lower, upper) == lower,
                    "rounded range draw must retain the excluded endpoint's predecessor");
        }

        auto previous_memory = std::make_shared<RuntimeMemory>(&upstream);
        std::weak_ptr<RuntimeMemory> old_lease = previous_memory;
        SeededRandom assigned{"old", previous_memory};
        previous_memory.reset();
        SeededRandom replacement{"new", memory};
        auto mirror = replacement;
        assigned = replacement;
        require(old_lease.expired(), "assignment must retire the old allocator after its state");
        require(assigned.next_u64() == mirror.next_u64(),
                "cross-resource assignment must adopt exact entropy");
    }
    require(upstream.counters().live_bytes == 0,
            "all RNG state and pool storage must retire after the final lease");
}

void nested_seed_spelling() {
    const double ticket = 65'537.0 / 131'072.0;
    const auto label = seed_ticket(ticket);
    require(label.view() == "0.5000076293945312",
            "nested Move seed must use ECMAScript's decimal tie spelling");
    auto memory = std::make_shared<RuntimeMemory>();
    SeededRandom step{"serakki:move-step:v1:" + std::string{label.view()}, memory};
    require(std::floor(step.next_f64() * 8.0) == 1.0,
            "decimal formatting must preserve the actual Wander choice");
    require(seed_ticket(-0.0).view() == "0" && seed_ticket(1e-6).view() == "0.000001" &&
                seed_ticket(1e-7).view() == "1e-7" &&
                seed_ticket(1e20).view() == "100000000000000000000" &&
                seed_ticket(1e21).view() == "1e+21" &&
                seed_ticket(std::numeric_limits<double>::denorm_min()).view() == "5e-324" &&
                seed_ticket(std::numeric_limits<double>::max()).view() == "1.7976931348623157e+308",
            "seed ticket formatting must retain ECMAScript decimal/exponent boundaries");
}

} // namespace

void run_numeric_random_tests() {
    canonical_numeric_admission();
    seeded_stream_and_retained_predecessor();
    nested_seed_spelling();
}
