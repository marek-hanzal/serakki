#pragma once

#include "counter/schema/counter.hpp"
#include "engine_symbol/schema/symbol.hpp"
#include "item_apply_receive/schema/interaction.hpp"
#include "item_location/schema/board_location.hpp"
#include "runtime_identity/schema/identity_text.hpp"

#include <memory>
#include <type_traits>
#include <variant>

namespace serakki {

struct CapturedItem;

struct JobEvent {
    IdentityText space, job_id, owner_item_id;
    Symbol item_uid, production_uid;
};
struct JobStarted {
    JobEvent job;
};
struct JobCompleted {
    JobEvent job;
};
enum class JobAbortReason : std::uint8_t { owner_removed, player_cancelled };
struct JobAborted {
    JobEvent job;
    JobAbortReason reason = JobAbortReason::owner_removed;
};
struct SpaceReset {
    IdentityText space;
    Symbol space_uid;
};
struct ItemMoved {
    IdentityText item_id;
    Symbol item_uid;
    BoardLocation previous_location, location;
};
struct ItemPlaced {
    IdentityText item_id;
    Symbol item_uid;
    IdentityText origin_item_id;
    BoardLocation previous_location, location;
};
struct ItemSwapped {
    IdentityText source_item_id, target_item_id;
    Symbol source_item_uid, target_item_uid;
    BoardLocation source_location, target_location;
};
enum class InteractionVia : std::uint8_t { move };
struct ItemInteracted {
    IdentityText space, source_item_id, target_item_id;
    Symbol source_item_uid, target_item_uid, interaction_uid;
    InteractionOn on = InteractionOn::apply;
    std::optional<InteractionVia> via;
    // A missing Space handle means this optional event-only location is absent.
    BoardLocation target_location;
};
struct ItemDisappeared {
    IdentityText space, item_id;
    Symbol item_uid;
    BoardLocation location;
};
struct CounterChanged {
    IdentityText item_id;
    Symbol item_uid, counter_uid;
    CounterState previous, state;
};
struct ItemRemoved {
    std::shared_ptr<const CapturedItem> snapshot;
};
struct ItemSpawned {
    IdentityText item_id;
    Symbol item_uid;
    IdentityText origin_item_id;
    BoardLocation location;
};
struct ItemConsumed {
    IdentityText space, source_item_id, owner_item_id;
    Symbol item_uid;
    BoardLocation source_location;
};
struct CurrentSpaceChanged {
    IdentityText previous_space, current_space;
    Symbol destroyed_space_uid;
};

using GameEventStorage =
    std::variant<JobStarted, JobCompleted, JobAborted, SpaceReset, ItemMoved, ItemPlaced,
                 ItemSwapped, ItemInteracted, ItemDisappeared, CounterChanged, ItemRemoved,
                 ItemSpawned, ItemConsumed, CurrentSpaceChanged>;

static_assert([]<std::size_t... Index>(std::index_sequence<Index...>) {
    return (
        (std::is_nothrow_copy_constructible_v<
             std::variant_alternative_t<Index, GameEventStorage>> &&
         std::is_nothrow_copy_assignable_v<std::variant_alternative_t<Index, GameEventStorage>> &&
         std::is_nothrow_move_constructible_v<
             std::variant_alternative_t<Index, GameEventStorage>> &&
         std::is_nothrow_move_assignable_v<std::variant_alternative_t<Index, GameEventStorage>>) &&
        ...);
}(std::make_index_sequence<std::variant_size_v<GameEventStorage>>{}));

// The paired macOS SDK variant copy lacks conditional noexcept. Every payload is
// checked above; this concrete boundary exposes that invariant to COW page storage.
struct GameEvent : GameEventStorage {
    using GameEventStorage::GameEventStorage;
    using GameEventStorage::operator=;
    GameEvent() = default;
    GameEvent(const GameEvent &other) noexcept
        : GameEventStorage(static_cast<const GameEventStorage &>(other)) {}
    GameEvent(GameEvent &&other) noexcept
        : GameEventStorage(static_cast<GameEventStorage &&>(other)) {}
    GameEvent &operator=(const GameEvent &other) noexcept {
        GameEventStorage::operator=(static_cast<const GameEventStorage &>(other));
        return *this;
    }
    GameEvent &operator=(GameEvent &&other) noexcept {
        GameEventStorage::operator=(static_cast<GameEventStorage &&>(other));
        return *this;
    }
};

struct JobAdmitted {
    JobEvent job;
};
struct LifecycleSettled {
    IdentityText item_id;
    Symbol item_uid;
    BoardLocation location;
    bool visible = true;
    // Current lifecycle leaves produce zero or one successor. This exact receipt
    // belongs to its table and never follows later replacement chains implicitly.
    IdentityText successor_id;
};
using EngineFactStorage = std::variant<GameEvent, JobAdmitted, LifecycleSettled>;
static_assert([]<std::size_t... Index>(std::index_sequence<Index...>) {
    return (
        (std::is_nothrow_copy_constructible_v<
             std::variant_alternative_t<Index, EngineFactStorage>> &&
         std::is_nothrow_copy_assignable_v<std::variant_alternative_t<Index, EngineFactStorage>> &&
         std::is_nothrow_move_constructible_v<
             std::variant_alternative_t<Index, EngineFactStorage>> &&
         std::is_nothrow_move_assignable_v<std::variant_alternative_t<Index, EngineFactStorage>>) &&
        ...);
}(std::make_index_sequence<std::variant_size_v<EngineFactStorage>>{}));
struct EngineFact : EngineFactStorage {
    using EngineFactStorage::EngineFactStorage;
    using EngineFactStorage::operator=;
    EngineFact() = default;
    EngineFact(const EngineFact &other) noexcept
        : EngineFactStorage(static_cast<const EngineFactStorage &>(other)) {}
    EngineFact(EngineFact &&other) noexcept
        : EngineFactStorage(static_cast<EngineFactStorage &&>(other)) {}
    EngineFact &operator=(const EngineFact &other) noexcept {
        EngineFactStorage::operator=(static_cast<const EngineFactStorage &>(other));
        return *this;
    }
    EngineFact &operator=(EngineFact &&other) noexcept {
        EngineFactStorage::operator=(static_cast<EngineFactStorage &&>(other));
        return *this;
    }
};

static_assert(std::is_nothrow_copy_constructible_v<GameEvent>);
static_assert(std::is_nothrow_copy_constructible_v<EngineFact>);

} // namespace serakki
