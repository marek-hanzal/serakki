#include "check.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/fn/find.hpp"
#include "flat-map/schema/map.hpp"

#include <cstdint>

namespace flat_map = serakki::flat_map;

void test_flat_map() {
    flat_map::Map<std::uint64_t, std::uint32_t> map;
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        ENGINE_CHECK(flat_map::insert_or_assign(map, index * 17, static_cast<std::uint32_t>(index)));
    }
    ENGINE_CHECK(map.entry_count == 2000);
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        auto *value = flat_map::find(map, index * 17);
        ENGINE_CHECK(value && *value == index);
    }
    for (std::uint64_t index = 1; index <= 2000; index += 2) {
        ENGINE_CHECK(flat_map::erase(map, index * 17));
    }
    ENGINE_CHECK(map.entry_count == 1000);
    for (std::uint64_t index = 1; index <= 2000; ++index) {
        auto *value = flat_map::find(map, index * 17);
        if (index % 2 == 1) {
            ENGINE_CHECK(value == nullptr);
        } else {
            ENGINE_CHECK(value && *value == index);
        }
    }
}
