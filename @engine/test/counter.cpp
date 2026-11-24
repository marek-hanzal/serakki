#include "check.hpp"
#include "counter/constant/bound_flags.hpp"
#include "counter/constant/max_magnitude.hpp"
#include "counter/fn/adjust.hpp"
#include "counter/fn/admit.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"

#include <optional>

namespace counter = serakki::counter;

void test_counter() {
    constexpr counter::Bounds bounds{-2, 10, counter::kHasMin | counter::kHasMax};
    const auto value = counter::admit(5);
    const auto delta = counter::admit(10);
    ENGINE_CHECK(value && value->units == 5 && delta);
    ENGINE_CHECK(!counter::admit(counter::kMaxMagnitude + 1));
    ENGINE_CHECK(counter::adjust(bounds, *value, *delta).units == 10);
    ENGINE_CHECK(counter::adjust(bounds, *value, counter::Value{-10}).units == -2);

    constexpr counter::Value ceiling{counter::kMaxMagnitude};
    constexpr counter::Value floor{-counter::kMaxMagnitude};
    constexpr counter::Bounds only_min{-2, 0, counter::kHasMin};
    constexpr counter::Bounds only_max{0, 10, counter::kHasMax};
    ENGINE_CHECK(counter::adjust(only_min, ceiling, counter::Value{1}) == ceiling);
    ENGINE_CHECK(counter::adjust(only_max, floor, counter::Value{-1}) == floor);
    constexpr counter::Bounds inverted{4, 2, counter::kHasMin | counter::kHasMax};
    ENGINE_CHECK(counter::adjust(inverted, *value, counter::Value{-10}).units == 2);
}
