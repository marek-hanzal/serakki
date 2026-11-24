#include "check.hpp"
#include "slot/schema/slot_vector.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "timing-wheel/fn/reset_horizon.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <vector>

void test_timing_wheel() {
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
    ENGINE_CHECK(due == SlotVector{3});
    timing_wheel::collect(wheel, 100, due);
    ENGINE_CHECK((due == SlotVector{3, 0, 4}));
    timing_wheel::rekey(wheel, 0, 300);
    timing_wheel::erase(wheel, 3);
    timing_wheel::erase(wheel, 4);

    timing_wheel::collect(wheel, 200, due);
    ENGINE_CHECK(due == SlotVector{5});
    timing_wheel::erase(wheel, 5);

    timing_wheel::collect(wheel, 300, due);
    ENGINE_CHECK((due == SlotVector{1, 0}));
    timing_wheel::rekey(wheel, 1, 500);
    timing_wheel::erase(wheel, 0);

    timing_wheel::collect(wheel, 60000, due);
    ENGINE_CHECK((due == SlotVector{1, 2}));
    timing_wheel::reset_horizon(wheel, 0);
    timing_wheel::collect(wheel, 500, due);
    ENGINE_CHECK(due == SlotVector{1});
}
