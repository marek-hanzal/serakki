#pragma once

#include <cstdint>

namespace serakki::slot {

/**
 * Reusable index into the World storage for an Item, Space or Job.
 * Board occupancy, ownership lists and timing wheels use it to reach
 * the record directly. The World can reuse a slot after its record retires.
 * Checkpoints carry runtime identities so restore can assign fresh slots.
 *
 * The engine reserves the maximum value as kNoSlot for absent records.
 */
using Slot = std::uint32_t;

}
