#pragma once

#include "catalog/schema/outcome_program.hpp"
#include "condition/schema/frame_facts.hpp"

#include <cstddef>
#include <optional>
#include <span>
#include <variant>

namespace serakki {
    struct OutcomeFrame {
        FrameFacts reads;
        BoardLocation placement_origin;
        Identity interaction_target = 0;
    };

    struct CounterWrite {
        CatalogReference counter;
        CounterNumber delta;
    };

    struct CounterPacket {
        Identity owner = 0;
        ItemHandle handle;
        CatalogReference definition;
        std::span<const CounterWrite> changes;
    };

    struct SelectedCounter {
        Identity owner = 0;
        ItemHandle handle;
        CatalogReference definition;
        CounterWrite change;
    };

    struct SelectedTransfer {
        Identity owner = 0;
        CatalogReference counter;
    };

    struct SelectedClock {
        Clock time;
    };

    struct SelectedEnvironment {
        Identity space = 0;
        CatalogReference environment;
        double duration = 0;
    };

    struct SelectedPlaylist {
        CatalogReference playlist;
    };

    struct SelectedRetire {
        Identity owner = 0;
    };

    struct SelectedReplace {
        Identity owner = 0;
        CatalogReference item;
    };

    struct SelectedMove {
        Identity owner = 0;
        CatalogReference definition;
        std::optional<Selector> target;
    };

    struct CandidateRange {
        std::size_t begin = 0, count = 0;
    };

    struct OrderCandidate {
        Identity id = 0;
        ItemHandle handle;
        CatalogReference definition;
        BoardLocation origin;
    };
    enum class OrderSubject : std::uint8_t { population, captured_self };

    struct SelectedOrder {
        Identity self = 0;
        CatalogReference recipe;
        OrderSubject subject = OrderSubject::population;
        CandidateRange candidates;
    };

    struct SelectedDestination {
        DestinationKind kind = DestinationKind::parent;
        Identity captured_space = 0;
        Identity owner = 0;
        CatalogReference room;
        bool owner_is_self = false;
    };

    struct SelectedSpawn {
        CatalogReference item;
        std::uint64_t quantity = 0;
        Placement placement = Placement::nearest;
        std::optional<SelectedDestination> destination;
        std::optional<ExplicitTarget> target;
    };

    struct SelectedSelfDrop {
        Identity owner = 0;
        Placement placement = Placement::nearest;
        std::optional<SelectedDestination> destination;
    };
    enum class NavigationKind : std::uint8_t { captured_instance, global, inventory };

    struct SelectedNavigation {
        NavigationKind kind = NavigationKind::captured_instance;
        Identity space = 0;
        Identity owner = 0;
        CatalogReference room;
    };

    struct SelectedReset {
        Identity space = 0;
        CatalogReference room;
        DefinitionId target_space_uid = 0;
    };

    using SelectedEffect = std::variant<
        SelectedCounter,
        SelectedTransfer,
        SelectedClock,
        SelectedEnvironment,
        SelectedPlaylist,
        SelectedRetire,
        SelectedReplace,
        SelectedMove,
        SelectedOrder,
        SelectedSpawn,
        SelectedSelfDrop,
        SelectedNavigation,
        SelectedReset>;

    class OutcomePlanner;
    struct SelectionStorage;

    // A concrete active-plan lease. Nested application receives another reusable
    // depth slot; it cannot invalidate this plan's effect or candidate addresses.
    class SelectedPlan {
      public:
        SelectedPlan(const SelectedPlan &) = delete;
        SelectedPlan &operator=(const SelectedPlan &) = delete;
        SelectedPlan(SelectedPlan &&other) noexcept;
        SelectedPlan &operator=(SelectedPlan &&) = delete;
        ~SelectedPlan();
        [[nodiscard]] std::span<const SelectedEffect> effects() const noexcept;
        [[nodiscard]] std::span<const OrderCandidate> candidates(CandidateRange range) const;
        [[nodiscard]] std::optional<CounterPacket> counter_packet() const noexcept;
        [[nodiscard]] bool needs_observation() const noexcept;
        [[nodiscard]] const OutcomeFrame &frame() const;
        [[nodiscard]] BoardLocation origin() const noexcept;
        [[nodiscard]] BoardLocation placement_origin() const noexcept;
        [[nodiscard]] Identity origin_item() const noexcept;

      private:
        SelectedPlan(OutcomePlanner &owner, SelectionStorage &storage, std::size_t depth) noexcept;
        OutcomePlanner *owner_;
        SelectionStorage *storage_;
        std::size_t depth_;
        friend class OutcomePlanner;
    };
} // namespace serakki
