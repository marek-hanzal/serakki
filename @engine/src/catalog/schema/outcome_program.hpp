#pragma once

#include "catalog/schema/program_fault.hpp"
#include "catalog/schema/selector.hpp"
#include "counter/schema/counter.hpp"
#include "game_clock/schema/clock.hpp"

#include <cstdint>
#include <optional>
#include <variant>

namespace serakki {
    enum class OutcomeForm : std::uint8_t { sequence, chances, alternatives };
    enum class Placement : std::uint8_t { nearest, random };
    enum class DestinationKind : std::uint8_t { previous, parent, global, inventory };
    enum class OwnerRole : std::uint8_t { self, interaction_target };

    struct Destination {
        DestinationKind kind = DestinationKind::parent;
        OwnerRole owner = OwnerRole::self;
        Prepared<CatalogReference> room;
    };

    struct ExplicitTarget {
        CatalogReference room;
        GridPoint cell;
    };

    struct Quantity {
        std::uint64_t minimum = 1, maximum = 1;
    };

    struct SpawnSubject {
        Prepared<std::optional<ExplicitTarget>> target;
        Prepared<CatalogReference> item;
        Prepared<Quantity> quantity;
    };

    struct SelfSubject {};

    using DropSubject = std::variant<SelfSubject, SpawnSubject>;

    struct CounterEffect {
        Prepared<CatalogReference> counter;
        Prepared<CounterNumber> delta;
    };

    struct TransferEffect {
        Prepared<CatalogReference> counter;
    };

    struct ClockEffect {
        Prepared<Clock> time;
    };

    struct EnvironmentEffect {
        Prepared<CatalogReference> environment;
        Prepared<double> duration;
    };

    struct PlaylistEffect {
        Prepared<CatalogReference> playlist;
    };

    struct RetireEffect {};

    struct ReplaceEffect {
        Prepared<CatalogReference> item;
    };

    struct MoveEffect {
        Prepared<std::optional<Selector>> target;
    };

    struct OrderTarget {
        bool self = true;
        CatalogReference item;
        Reach reach = Reach::board;
    };

    struct OrderEffect {
        Prepared<CatalogReference> recipe;
        Prepared<OrderTarget> target;
    };

    struct DropEffect {
        Prepared<Placement> placement;
        Prepared<std::optional<Destination>> destination;
        Prepared<DropSubject> subject;
    };

    struct NavigationEffect {
        Prepared<Destination> destination;
    };

    struct ResetEffect {
        Prepared<CatalogReference> target_room;
        Prepared<CatalogReference> room;
    };

    struct InvalidEffect {
        ProgramFault fault;
    };

    using EffectValue = std::variant<
        CounterEffect,
        TransferEffect,
        ClockEffect,
        EnvironmentEffect,
        PlaylistEffect,
        RetireEffect,
        ReplaceEffect,
        MoveEffect,
        OrderEffect,
        DropEffect,
        NavigationEffect,
        ResetEffect,
        InvalidEffect>;

    struct EffectInstruction {
        Prepared<CatalogReference> available;
        EffectValue effect;
    };

    struct ChanceInstruction {
        Prepared<double> chance;
        Prepared<ProgramRange> effects;
    };

    struct ChoiceInstruction {
        Prepared<OutcomeForm> form;
        Prepared<CatalogReference> available;
        Prepared<double> weight;
        Prepared<ProgramRange> entries;
    };

    struct OutcomeProgram {
        Prepared<OutcomeForm> form;
        Prepared<CatalogReference> available;
        Prepared<ProgramRange> choices;
        bool direct_counters = false;
    };
} // namespace serakki
