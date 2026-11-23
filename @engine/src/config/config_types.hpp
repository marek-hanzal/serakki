#pragma once

#include "clock/schema/clock.hpp"
#include "config/schema/slice.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/def_ref.hpp"
#include "query/schema/reach.hpp"
#include "selector/schema/selector.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <variant>

namespace neon {

struct DeferredFault {
    std::string message;
};

template <typename T>
using Compiled = std::expected<T, DeferredFault>;

// --- Outcomes ---

enum class OutcomeForm : std::uint8_t { sequence, rolls, weighted };
enum class PlacementKind : std::uint8_t { drop, random };
enum class DestKind : std::uint8_t { previous, parent, global, inventory };
enum class OwnerRole : std::uint8_t { self, interaction_target };

struct DestSpec {
    DestKind kind = DestKind::global;
    OwnerRole owner = OwnerRole::self;
    Compiled<DefRef> space = DefRef{};
};

struct QuantityRange {
    std::uint64_t min_q = 1;
    std::uint64_t max_q = 1;
};

struct SpawnTarget {
    DefRef space{};
    std::uint64_t x = 0;
    std::uint64_t y = 0;
};

struct OrderTargetSpec {
    bool is_self = false;
    DefRef item{};
    serakki::query::Reach reach = serakki::query::Reach::board;
};

struct CounterEff {
    Compiled<DefRef> counter = DefRef{};
    Compiled<serakki::counter::Value> delta = serakki::counter::Value{};
};

struct TransferEff {
    Compiled<DefRef> counter = DefRef{};
};

struct ClockEff {
    Compiled<serakki::clock::Clock> time = serakki::clock::Clock{};
};

struct AtmoEff {
    Compiled<DefRef> atmosphere = DefRef{};
    Compiled<std::uint64_t> duration_ms = 0;
};

struct PlaylistEff {
    /* The compiler resolves this UID against the playlist catalog. */
    serakki::uid::Uid playlist_uid = 0;
};

struct RemoveEff {};

struct ReplaceEff {
    Compiled<DefRef> item = DefRef{};
};

struct SpaceNavEff {
    Compiled<DestSpec> dest = DestSpec{};
};

struct SpaceResetEff {
    Compiled<DefRef> space = DefRef{};
    Compiled<DefRef> target_space = DefRef{};
};

struct ItemEff {
    bool is_self = false;
    Compiled<DefRef> item = DefRef{};
    Compiled<QuantityRange> qty = QuantityRange{};
    Compiled<PlacementKind> placement = PlacementKind::drop;
    Compiled<std::optional<DestSpec>> dest = std::optional<DestSpec>{};
    Compiled<std::optional<SpawnTarget>> target = std::optional<SpawnTarget>{};
};

struct MoveEff {
    Compiled<std::optional<serakki::selector::Selector>> target = std::optional<serakki::selector::Selector>{};
};

struct OrderEff {
    Compiled<OrderTargetSpec> target = OrderTargetSpec{};
    Compiled<serakki::uid::Uid> recipe_uid = 0;
};

struct InvalidEff {
    DeferredFault fault{};
};

using EffectBody = std::variant<
    InvalidEff,
    CounterEff,
    TransferEff,
    ClockEff,
    AtmoEff,
    PlaylistEff,
    RemoveEff,
    ReplaceEff,
    SpaceNavEff,
    SpaceResetEff,
    ItemEff,
    MoveEff,
    OrderEff>;

struct EffectInstr {
    Compiled<DefRef> available = DefRef{};
    EffectBody body = InvalidEff{};
};

struct ChanceGroup {
    static constexpr std::uint32_t kPercentScale = 100;

    Compiled<std::uint32_t> chance = kPercentScale;
    Compiled<Slice> effects = Slice{};
};

struct ChoiceBranch {
    static constexpr std::uint8_t kMaxWeight = 128;

    Compiled<DefRef> available = DefRef{};
    Compiled<std::uint8_t> weight = std::uint8_t{1};
    Compiled<OutcomeForm> form = OutcomeForm::sequence;
    Compiled<Slice> entries = Slice{};
};

struct OutcomeProgram {
    Compiled<DefRef> available = DefRef{};
    Compiled<OutcomeForm> form = OutcomeForm::sequence;
    Compiled<Slice> choices = Slice{};
    bool fast_direct_counters = false;
};

} // namespace neon
