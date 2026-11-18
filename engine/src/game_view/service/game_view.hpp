#pragma once

#include "movement/service/movement.hpp"
#include "production/service/material_allocator.hpp"
#include <optional>

namespace serakki {
    class BinaryReplyWriter;

    // Numeric UI reads own no World state. Their one caller-owned fence pins every
    // Condition, material and ownership observation used by a completed DTO.
    class GameView {
      public:
        struct DetailSubject {
            Identity item = 0;
            std::optional<CapturedItem> removed;
            std::uint64_t removed_at = 0;
        };

        struct Target {
            BoardLocation location;
            std::optional<SemanticDropOccupant> occupant;
        };
        enum class Invalidation : std::uint8_t { none, unavailable, moved };

        struct Interaction {
            std::uint64_t id = 0, target_revision = 0;
            SemanticDropSource source;
            Identity hold = 0;
            std::optional<Target> target;
            Invalidation invalidated = Invalidation::none;
        };

        GameView(const Catalog &catalog, Conditions &conditions, Movement &movement)
            : catalog_(catalog), conditions_(conditions), movement_(movement), materials_(catalog) {
        }

        struct BoardActor {
            Identity id;
            DefinitionId definition, material;
            GridPoint position;
            std::optional<double> progress;
            bool running, shortcut;
        };

        struct Board {
            struct Transition {
                double progress;
                DefinitionId from;
            };

            Identity space;
            DefinitionId definition, atmosphere;
            std::vector<BoardActor> actors;
            std::optional<Transition> transition;
        };

        struct BoardNotice {
            std::uint64_t sequence;
            DefinitionId destination, destroyed = 0;
            bool home = false;
        };

        struct InstanceFilter {
            std::vector<Identity> items;
            std::vector<DefinitionId> definitions;
            std::optional<DefinitionId> definition;
            std::optional<Identity> space;
        };

        [[nodiscard]] Board board(const WorldRead &read, Identity space);
        static void append_board(BinaryReplyWriter &output, const Board &board, std::uint64_t epoch,
                                 const std::optional<BoardNotice> &notice = {});
        void append_detail(BinaryReplyWriter &output, const WorldRead &read, std::uint64_t watch,
                           const DetailSubject &subject);
        void append_interaction(BinaryReplyWriter &output, const WorldRead &read,
                                const Interaction &interaction, bool simple);
        void append_production_status(BinaryReplyWriter &output, const WorldRead &read,
                                      Identity owner);
        void append_instances(BinaryReplyWriter &output, const WorldRead &read,
                              const InstanceFilter &filters) const;
        void append_inspection(BinaryReplyWriter &output, const WorldRead &read,
                               Identity item) const;
        void append_board_text(BinaryReplyWriter &output, const WorldRead &read,
                               Identity space) const;
        [[nodiscard]] DefinitionId material(const WorldRead &read, ItemHandle item);
        [[nodiscard]] bool shortcut(const WorldRead &read, ItemHandle item);
        [[nodiscard]] bool control_enabled(const WorldRead &read, ItemHandle owner,
                                           CatalogSlot recipe, std::optional<Identity> job);

      private:
        struct LineState {
            DefinitionId recipe;
            std::uint64_t runtime_ms;
            std::size_t input_count;
            bool visible, enabled, controllable, paid, material_ready, play_ready, can_cancel;
            std::optional<PaidJob> work;
            std::optional<std::vector<MaterialAllocator::Availability>> readiness;
            std::optional<ConditionResult> blocking_hint;
        };

        static void append_line(BinaryReplyWriter &output, const LineState &line);
        [[nodiscard]] ConditionResult gate(const WorldRead &read, ItemHandle owner,
                                           CatalogReference condition, bool explain);
        [[nodiscard]] LineState detail_line(const WorldRead &read, const CatalogItem &item,
                                            const CatalogRecipe &line,
                                            std::optional<ItemHandle> owner,
                                            std::optional<PaidJob> job);
        const Catalog &catalog_;
        Conditions &conditions_;
        Movement &movement_;
        MaterialAllocator materials_;
    };
} // namespace serakki
