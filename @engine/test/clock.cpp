#include "clock/schema/clock.hpp"
#include "check.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/fn/step.hpp"

#include <optional>

void test_clock() {
    auto time = serakki::clock::admit(0);
    ENGINE_CHECK(time && time->milliseconds == 0);
    ENGINE_CHECK(serakki::clock::step(*time).milliseconds == 2'250);
    ENGINE_CHECK(!serakki::clock::admit(-1));
    ENGINE_CHECK(!serakki::clock::admit(serakki::clock::kDayMs));
    for (int i = 0; i < 38400; ++i) {
        time = serakki::clock::step(*time);
    }
    ENGINE_CHECK(time->milliseconds == 0);
}
