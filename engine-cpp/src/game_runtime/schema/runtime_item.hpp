#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "item_location/schema/board_location.hpp"
#include "runtime_identity/schema/identity_text.hpp"
#include "runtime_memory/schema/storage_range.hpp"

#include <cstdint>
#include <type_traits>

namespace serakki {

struct ItemHandle {
    std::uint32_t slot = 0;
    std::uint32_t generation = 0;
    friend bool operator==(ItemHandle, ItemHandle) = default;
};

// Dynamic values only. Config definitions are shared, and optional receipt data
// lives in separate versioned storage. Coordinates narrow only after admission
// against the authored 1..64 Board bounds; this is not a new schema limit.
struct RuntimeItem {
    IdentityText id;
    IdentityText revision;
    IdentityText hold_id;
    IdentityText space;
    std::uint64_t interaction_sequence = 0;
    Symbol item_uid;
    std::uint32_t generation = 0;
    StorageRange counters;
    StorageRange inventories;
    StorageRange schedule;
    std::uint8_t x = 0;
    std::uint8_t y = 0;
    std::uint8_t flags = 0;

    static constexpr std::uint8_t counters_present = 1;
    static constexpr std::uint8_t inventories_present = 2;
    static constexpr std::uint8_t schedule_present = 4;
    static constexpr std::uint8_t interaction_sequence_present = 8;

    [[nodiscard]] Position position() const noexcept { return {x, y}; }
    [[nodiscard]] BoardLocation location() const noexcept { return {space, position()}; }
    [[nodiscard]] bool has_counters() const noexcept { return (flags & counters_present) != 0; }
    [[nodiscard]] bool has_inventories() const noexcept {
        return (flags & inventories_present) != 0;
    }
    [[nodiscard]] bool has_schedule() const noexcept { return (flags & schedule_present) != 0; }
    [[nodiscard]] bool has_interaction_sequence() const noexcept {
        return (flags & interaction_sequence_present) != 0;
    }
    [[nodiscard]] bool is_available() const noexcept { return !hold_id.present(); }
};

static_assert(std::is_nothrow_copy_constructible_v<RuntimeItem>);
static_assert(sizeof(RuntimeItem) <= 80);

} // namespace serakki
