#pragma once

#include <cstdint>

namespace serakki::runtime::item {

/* Insertion order of an Item across Spaces. Slot reuse never changes this order. */
using OrderKey = std::uint64_t;

}
