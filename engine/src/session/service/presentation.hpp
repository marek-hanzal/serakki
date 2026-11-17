#pragma once

#include "game_view/service/game_view.hpp"
#include "receipt/service/receipt_arena.hpp"
#include <span>

namespace serakki {
// Only finite UI leases and cosmetic receipts live here. World reads always
// return to World; a terminal watch owns one exact removed Item, not a snapshot.
class Presentation {
  public:
    struct Delta {
        bool reset = false, board_retired = false;
        std::optional<GameView::DetailSubject> subject;
        std::optional<GameView::Invalidation> invalidation;
        std::optional<nlohmann::ordered_json> notice;
        std::optional<std::uint64_t> navigation;
        std::vector<nlohmann::ordered_json> facts;
        std::uint64_t steps = 0;
    };
    Presentation() { facts_.reserve(128); }
    [[nodiscard]] Delta prepare(const WorldRead &before, const WorldRead &after,
                                const ReceiptArena &arena, std::span<const std::uint32_t> published,
                                std::uint64_t sequence, std::uint64_t steps,
                                DefinitionId home) const;
    void committed(Delta delta) noexcept;
    [[nodiscard]] nlohmann::ordered_json projection(GameView &view, const WorldRead &read,
                                                    const nlohmann::ordered_json &previous,
                                                    bool simple);
    [[nodiscard]] nlohmann::ordered_json detail_context() const;
    [[nodiscard]] std::uint64_t epoch() const noexcept { return epoch_; }
    [[nodiscard]] std::uint64_t revision() const noexcept { return revision_; }
    [[nodiscard]] std::uint64_t reset_revision() const noexcept { return reset_revision_; }
    [[nodiscard]] std::uint64_t steps() const noexcept { return steps_; }
    [[nodiscard]] bool reset_pending() const noexcept { return reset_; }
    [[nodiscard]] bool pending() const noexcept {
        return reset_ || !facts_.empty() || navigation_.has_value();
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
    void started(GameView::Interaction value) noexcept { interaction_ = std::move(value); }
    void retire(std::uint64_t id) noexcept;
    void set_selection(std::uint64_t revision, std::optional<std::uint64_t> observation,
                       std::optional<std::uint64_t> watch, Identity target, std::uint64_t sequence);
    void target(std::uint64_t id, std::uint64_t revision, std::optional<GameView::Target> target);
    void consume(std::uint64_t sequence, std::uint64_t revision, std::uint64_t reset_revision,
                 std::optional<std::uint64_t> navigation);
    void reset();

  private:
    std::uint64_t epoch_ = 0, revision_ = 0, reset_revision_ = 0, steps_ = 0, observed_after_ = 0;
    bool reset_ = true, navigation_baseline_ = true;
    std::optional<std::uint64_t> observation_, watch_, navigation_, retired_;
    GameView::DetailSubject subject_;
    std::optional<GameView::Interaction> interaction_;
    nlohmann::ordered_json notice_;
    std::vector<nlohmann::ordered_json> facts_;
};
} // namespace serakki
