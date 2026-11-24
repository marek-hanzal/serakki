#include "check.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <utility>
#include <span>

void test_vector() {
    serakki::vector::Vector<std::uint64_t, 2> values;
    ENGINE_CHECK(values.size == 0);
    serakki::vector::push_back(values, 10);
    serakki::vector::push_back(values, 20);
    ENGINE_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 20U}));
    serakki::vector::push_back(values, 30);
    ENGINE_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 20U, 30U}));
    serakki::vector::insert(values, 1, 15);
    ENGINE_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 15U, 20U, 30U}));
    serakki::vector::erase(values, 2);
    ENGINE_CHECK(std::ranges::equal(serakki::vector::view(values), std::array{10U, 15U, 30U}));
    auto copy = values;
    ENGINE_CHECK(std::ranges::equal(serakki::vector::view(copy), std::array{10U, 15U, 30U}));
    auto moved = std::move(copy);
    ENGINE_CHECK(copy.size == 0 && std::ranges::equal(serakki::vector::view(moved), std::array{10U, 15U, 30U}));
}
