#pragma once

#include "game_view/service/game_view.hpp"
#include "receipt/service/receipt_arena.hpp"
#include <span>
#include <variant>

namespace serakki {
    // Only finite UI leases and cosmetic receipts live here. World reads always
    // return to World; a terminal watch owns one exact removed Item, not a snapshot.
    class Presentation {
        enum class Sound : std::uint8_t {
            job_started,
            job_completed,
            job_aborted,
            item_consumed,
            item_interacted,
            item_spawned,
            item_placed,
            item_moved,
            item_swapped,
            item_disappeared,
            space_changed,
        };

        struct ProductionStarted {
            Identity owner;
            DefinitionId recipe;
        };

        struct MaterialConsumed {
            Identity source, owner;
            DefinitionId definition;
        };

        struct MoveContact {
            SemanticDropSource source, target;
        };

        struct PlacementOrigin {
            struct Origin {
                Identity item;
                BoardLocation location;
            };

            SemanticDropSource item;
            std::optional<Origin> origin;
        };

        struct Audio {
            Sound event;
            double strength;
        };

        using FactValue =
            std::variant<ProductionStarted, MaterialConsumed, MoveContact, PlacementOrigin, Audio>;

        struct Fact {
            std::uint64_t sequence;
            Identity space;
            FactValue value;
        };

      public:
        struct ObservedBoard {
            struct Actor {
                Identity id;
                DefinitionId definition, material;
            };

            std::uint64_t epoch;
            Identity space;
            std::vector<Actor> actors;
        };

        struct Delta {
            bool reset = false, board_retired = false;
            std::optional<GameView::DetailSubject> subject;
            std::optional<GameView::Invalidation> invalidation;
            std::optional<GameView::BoardNotice> notice;
            std::optional<std::uint64_t> navigation;
            std::vector<Fact> facts;
            std::uint64_t steps = 0;
        };

        Presentation() {
            facts_.reserve(128);
        }

        [[nodiscard]] Delta prepare(
            const WorldRead &before,
            const WorldRead &after,
            const ReceiptArena &arena,
            std::span<const std::uint32_t> published,
            std::uint64_t sequence,
            std::uint64_t steps,
            DefinitionId home
        ) const;
        void committed(Delta delta) noexcept;
        void append_projection(
            BinaryReplyWriter &output,
            GameView &view,
            const WorldRead &read,
            const ObservedBoard *previous,
            bool simple
        );
        void append_detail_context(BinaryReplyWriter &output) const;

        [[nodiscard]] std::uint64_t epoch() const noexcept {
            return epoch_;
        }

        [[nodiscard]] std::uint64_t revision() const noexcept {
            return revision_;
        }

        [[nodiscard]] std::uint64_t reset_revision() const noexcept {
            return reset_revision_;
        }

        [[nodiscard]] std::uint64_t steps() const noexcept {
            return steps_;
        }

        [[nodiscard]] bool reset_pending() const noexcept {
            return reset_;
        }

        [[nodiscard]] bool pending() const noexcept {
            return reset_ || !facts_.empty() || navigation_.has_value();
        }

        [[nodiscard]] bool has_board_facts() const noexcept {
            return observation_.has_value() && !facts_.empty();
        }

        [[nodiscard]] std::optional<std::uint64_t> navigation() const noexcept {
            return navigation_baseline_ ? std::nullopt : navigation_;
        }

        [[nodiscard]] const std::optional<GameView::Interaction> &interaction() const noexcept {
            return interaction_;
        }

        [[nodiscard]] GameView::Invalidation invalidation(const WorldRead &read) const;

        [[nodiscard]] bool is_retired(std::uint64_t id) const noexcept {
            return retired_ && id <= *retired_;
        }

        void started(GameView::Interaction value) noexcept {
            interaction_ = value;
        }

        void retire(std::uint64_t id) noexcept;
        void set_selection(
            std::uint64_t revision,
            std::optional<std::uint64_t> observation,
            std::optional<std::uint64_t> watch,
            Identity target,
            std::uint64_t sequence
        );
        void
        target(std::uint64_t id, std::uint64_t revision, std::optional<GameView::Target> target);
        void consume(
            std::uint64_t sequence,
            std::uint64_t revision,
            std::uint64_t reset_revision,
            std::optional<std::uint64_t> navigation
        );
        void reset();

      private:
        std::uint64_t epoch_ = 0, revision_ = 0, reset_revision_ = 0, steps_ = 0,
                      observed_after_ = 0;
        bool reset_ = true, navigation_baseline_ = true;
        std::optional<std::uint64_t> observation_, watch_, navigation_, retired_;
        GameView::DetailSubject subject_;
        std::optional<GameView::Interaction> interaction_;
        std::optional<GameView::BoardNotice> notice_;
        std::vector<Fact> facts_;
        [[nodiscard]] static std::string_view sound_name(Sound event);
    };
} // namespace serakki
