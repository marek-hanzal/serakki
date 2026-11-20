#pragma once

#include "movement/schema/interaction.hpp"
#include "outcome/schema/outcome_status.hpp"
#include "outcome/service/outcome_planner.hpp"
#include "receipt/service/receipt_arena.hpp"

#include <array>
#include <cstdint>
#include <optional>

namespace serakki {
    class OutcomeExecutor;

    // One sequential routing/contact owner. A route is fully reduced to one owned
    // step before authored contact execution can reenter and reuse its scratch.
    //
    // Routing: every Move re-finds a concrete matching Item from the live draft and
    // keeps no selector, target or route in the World. Wander chooses uniformly among
    // legal empty neighbors and occupied neighbors with a structurally matching
    // Apply/Receive rule. A targeted Move runs one breadth-first search to every
    // selector-matching identity in the exact current Space instance: eight neighbors
    // cost one step, a diagonal needs both orthogonal side cells enabled and unclaimed,
    // non-target occupants are obstacles and targets are endpoints, never transit
    // cells. The nearest reachable target wins with row-major target and first-step
    // ties; an unreachable nearer match never hides a reachable farther one. Only the
    // exact Self instance is excluded. Each invocation advances at most one cell or
    // attempts one directional Apply/Receive contact; a target without an interaction
    // is approached and then waited beside.
    class Movement {
      public:

        Movement(const Catalog &catalog, Conditions &conditions, OutcomePlanner &planner)
            : catalog_(catalog), conditions_(conditions), planner_(planner) {
        }

        Movement(const Movement &) = delete;
        Movement &operator=(const Movement &) = delete;

        [[nodiscard]] OutcomeStatus move(
            World &world,
            ReceiptArena &receipts,
            const SelectedMove &movement,
            const WorldRead &population,
            Random &random,
            std::uint16_t &remaining_moves,
            OutcomeExecutor &executor
        );
        [[nodiscard]] ReceiveResult receive(
            World &world,
            ReceiptArena &receipts,
            const ReceiveCommand &command,
            const WorldRead &population,
            Random &random,
            OutcomeExecutor &executor
        );
        [[nodiscard]] DropResult drop(
            World &world,
            ReceiptArena &receipts,
            const DropCommand &command,
            const WorldRead &population,
            Random &random,
            OutcomeExecutor &executor
        );
        [[nodiscard]] DropKind preview(const WorldRead &read, const DropCommand &command) const;

      private:
        struct SelectedContact {
            const CatalogContact *rule = nullptr;
            ContactHeader header;
        };

        struct DropPlan {
            DropKind kind = DropKind::reject;
            DropRejectedReason reason = DropRejectedReason::blocked;
            ItemHandle source, target;
            std::optional<SelectedContact> contact;
        };

        struct Step {
            GridPoint cell;
            std::optional<ItemHandle> contact;
        };

        struct PathCell {
            std::uint32_t seen = 0, endpoint_epoch = 0;
            ItemHandle endpoint;
        };

        struct QueuedCell {
            std::uint16_t cell = 0, first = 0;
        };

        struct Neighbors {
            std::array<std::uint16_t, 8> cells{};
            std::uint8_t count = 0;
        };

        [[nodiscard]] std::optional<SelectedContact>
        select(const WorldRead &subjects, ItemHandle source, ItemHandle target) const;
        [[nodiscard]] std::optional<SelectedContact>
        select(const CatalogItem &source, const CatalogItem &target) const;
        [[nodiscard]] OutcomeStatus interact(
            World &world,
            ReceiptArena &receipts,
            const WorldRead &population,
            const WorldRead &subjects,
            ItemHandle source,
            ItemHandle target,
            const SelectedContact &selected,
            Random &random,
            OutcomeExecutor &executor
        );
        [[nodiscard]] std::optional<Step>
        route(const RouteRead &board, const std::optional<Selector> &target, Random &random);
        [[nodiscard]] Neighbors neighbors(std::uint16_t cell, const CatalogSpace &geometry) const;
        [[nodiscard]] bool free(std::uint8_t x, std::uint8_t y, const CatalogSpace &geometry) const;
        template <typename Command>
        [[nodiscard]] DropPlan classify_drop(const WorldRead &read, const Command &command) const;
        template <typename Command>
        [[nodiscard]] DropResult drop_command(
            World &world,
            ReceiptArena &receipts,
            const Command &command,
            const WorldRead &population,
            Random &random,
            OutcomeExecutor &executor
        );
        const Catalog &catalog_;
        Conditions &conditions_;
        OutcomePlanner &planner_;
        std::array<PathCell, 4096> cells_{};
        std::array<QueuedCell, 4096> queue_{};
        std::array<std::uint64_t, 64> occupied_{};
        std::uint32_t epoch_ = 0;
    };
} // namespace serakki
