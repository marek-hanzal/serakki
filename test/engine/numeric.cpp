#include "counter/schema/counter.hpp"
#include "game_clock/schema/clock.hpp"
#include "game_random/service/random.hpp"
#include "session/schema/identity.hpp"

#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>

namespace {
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    CounterNumber counter(double value) {
        const auto admitted = CounterNumber::admit(value);
        if (!admitted)
            throw std::runtime_error("Numeric Counter fixture is invalid");
        return *admitted;
    }

    Clock clock(double value) {
        const auto admitted = Clock::admit(value);
        if (!admitted)
            throw std::runtime_error("Numeric Clock fixture is invalid");
        return *admitted;
    }
} // namespace

// These fixed boundary values protect saved numeric truth, the public random
// stream and identity exhaustion independently of whole-command replay parity.
void run_numeric_tests() {
    require(
        counter(0.005).units() == 1 && counter(-0.005).units() == 0 &&
            counter(std::nextafter(0.005, 0.0)).units() == 0,
        "Counter half ties must round toward positive infinity without rounding early"
    );
    require(
        std::bit_cast<std::uint64_t>(counter(-0.0).number()) == 0,
        "Canonical Counter zero must be positive"
    );
    require(
        counter(1'000'000).units() == 100'000'000 && counter(-1'000'000).units() == -100'000'000 &&
            !CounterNumber::admit(
                std::nextafter(1'000'000.0, std::numeric_limits<double>::infinity())
            ) &&
            !CounterNumber::admit(std::numeric_limits<double>::quiet_NaN()),
        "Counter admission must retain technical endpoints and reject raw invalid input"
    );
    require(
        CounterBounds{0, 300, 3}.admits(counter(2)) &&
            !CounterBounds{300, 400, 3}.admits(counter(2)) && !CounterBounds{}.admits(counter(2)),
        "Saved Counter bounds must contain the value and have an actual endpoint"
    );
    require(
        clock(1439.99999).units() == 0 && clock(0).next_step().units() == 375 &&
            !Clock::admit(-0.000001) && !Clock::admit(1440) &&
            !Clock::admit(std::numeric_limits<double>::infinity()),
        "Clock admission and rounded midnight must retain canonical integer time"
    );
    auto day = clock(720);
    for (int step = 0; step < 38'400; ++step)
        day = day.next_step();
    require(day == clock(720), "A full fixed-step day must not accumulate Clock drift");

    // Published xoshiro128** 1.1 stream for the seed [1,2,3,4].
    constexpr std::array<std::uint32_t, 10> expected{11520,
                                                     0,
                                                     5927040,
                                                     70819200,
                                                     2031721883,
                                                     1637235492,
                                                     1287239034,
                                                     3734860849,
                                                     3729100597,
                                                     4258142804};
    Random stream({1, 2, 3, 4});
    const auto retained = stream;
    for (const auto word : expected)
        require(stream.word() == word, "Published xoshiro stream mismatch");
    auto candidate = retained;
    require(
        candidate.unit() == 11520.0 / 4294967296.0 && candidate.word() == 0,
        "A unit draw must consume exactly one random word"
    );
    candidate = retained;
    require(
        candidate.integer(7, 7) == 7 && candidate.integer(7, 8, true) == 7 &&
            candidate.words() == retained.words(),
        "Singleton integer ranges must not consume entropy"
    );
    bool rejected = false;
    try {
        static_cast<void>(candidate.integer(0, 9'007'199'254'740'991ULL));
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    require(
        rejected && candidate.words() == retained.words(),
        "An invalid integer span must reject before consuming entropy"
    );
    for (const auto upper : std::array{1.0, -1.0, 0.0}) {
        const auto lower = std::nextafter(upper, -std::numeric_limits<double>::infinity());
        auto bounded = retained;
        require(
            bounded.between(lower, upper) == lower,
            "A floating random range must preserve its half-open endpoint"
        );
    }
    rejected = false;
    try {
        static_cast<void>(Random({0, 0, 0, 0}));
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    require(rejected, "An all-zero random state must be rejected");

    IdentityIssuer issuer;
    require(
        issuer.issue() == 1 && issuer.issue() == 2 && issuer.cursor() == 2,
        "Identity issuance must advance the session cursor"
    );
    const auto discarded = issuer.issue();
    require(
        discarded == 3 && issuer.cursor() == 3,
        "Discarding issued work must not rewind its session cursor"
    );
    IdentityIssuer tail(last_identity - 1);
    require(tail.issue() == last_identity, "The final safe runtime identity must be issuable");
    rejected = false;
    try {
        static_cast<void>(tail.issue());
    } catch (const std::overflow_error &) {
        rejected = true;
    }
    require(
        rejected && tail.cursor() == last_identity,
        "Identity exhaustion must reject before incrementing the cursor"
    );
}
