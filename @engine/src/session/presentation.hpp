#pragma once

#include "projection/projection.hpp"
#include "world/receipts.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <variant>
#include <vector>
#include <string_view>
#include <utility>

namespace neon {
class Skb2Writer;
class World;

class Presentation {
  public:
    struct ObservedActor {
        Identity id = 0;
        DefUid item_uid = 0;
        DefUid material_uid = 0;
    };

    struct ObservedBoard {
        std::uint64_t epoch = 0;
        Identity space = 0;
        std::vector<ObservedActor> actors;
    };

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

    struct ProdStartedFact {
        Identity owner = 0;
        DefUid recipe = 0;
    };
    struct MatConsumedFact {
        Identity source = 0;
        Identity owner = 0;
        DefUid item_uid = 0;
    };
    struct MoveContactFact {
        SemanticDropSource source{};
        SemanticDropSource target{};
    };
    struct PlaceOriginFact {
        struct Origin {
            Identity item = 0;
            BoardLoc location{};
        };
        SemanticDropSource item{};
        std::optional<Origin> origin;
    };
    struct AudioFact {
        Sound event = Sound::job_started;
        double strength = 1.0;
    };

    using FactPayload =
        std::variant<ProdStartedFact, MatConsumedFact, MoveContactFact, PlaceOriginFact, AudioFact>;

    struct Fact {
        std::uint64_t sequence = 0;
        Identity space = 0;
        FactPayload payload;
    };

    struct LiveNavigation {
        std::uint64_t sequence;
        bool initialized;
    };

    struct Delta {
        std::uint64_t steps = 0;
        std::optional<DetailSubject> subject;
        std::optional<InteractionInvalidation> invalidation;
        std::optional<LiveNavigation> navigation;
        std::optional<BoardNotice> notice;
        bool board_retired = false;
        bool reset = false;
        std::vector<Fact> facts;
    };

    Presentation() { facts_.reserve(128); }

    [[nodiscard]] std::uint64_t revision() const noexcept { return revision_; }
    [[nodiscard]] std::uint64_t epoch() const noexcept { return epoch_; }
    [[nodiscard]] std::uint64_t steps() const noexcept { return steps_; }
    [[nodiscard]] std::uint64_t reset_revision() const noexcept { return reset_revision_; }
    [[nodiscard]] bool reset_pending() const noexcept { return reset_; }
    [[nodiscard]] std::optional<LiveNavigation> navigation() const noexcept {
        return navigation_baseline_ ? std::nullopt : navigation_;
    }
    [[nodiscard]] const std::optional<ActiveInteractionView> &interaction() const noexcept {
        return interaction_;
    }
    [[nodiscard]] bool has_board_facts() const noexcept { return observation_.has_value() && !facts_.empty(); }
    [[nodiscard]] bool pending() const noexcept {
        return reset_ || navigation_.has_value() || !facts_.empty();
    }
    [[nodiscard]] bool is_retired(std::uint64_t id) const noexcept {
        return retired_.has_value() && id <= *retired_;
    }

    [[nodiscard]] InteractionInvalidation check_invalidation(const World &world) const noexcept;

    [[nodiscard]] Delta prepare_delta(
        const World &world,
        Identity before_cur,
        DefUid before_def,
        Identity base_cursor,
        const ReceiptArena &arena,
        std::span<const std::uint32_t> published,
        std::uint64_t next_seq,
        std::uint64_t steps,
        DefUid home_uid
    ) const;

    void apply_delta(Delta delta) noexcept;

    void set_selection(
        std::uint64_t rev,
        std::optional<std::uint64_t> obs,
        std::optional<std::uint64_t> watch,
        Identity target,
        std::uint64_t cur_seq
    );
    void set_target(std::uint64_t id, std::uint64_t rev, std::optional<InteractionTargetView> tgt);
    void started_interaction(ActiveInteractionView inter) noexcept { interaction_ = std::move(inter); }
    void retire_interaction(std::uint64_t id) noexcept;
    void consume(
        std::uint64_t through_seq,
        std::uint64_t rev,
        std::uint64_t reset_rev,
        std::optional<std::uint64_t> nav_seq
    );
    void reset();

    void write_detail_context(Skb2Writer &w) const;
    void write_projection(
        Skb2Writer &w,
        ProjectionService &proj,
        World &world,
        const ObservedBoard *prev_board,
        bool simple_mode
    );

  private:
    static std::string_view sound_name(Sound s) noexcept;

    std::uint64_t revision_ = 0;
    std::optional<std::uint64_t> observation_;
    std::uint64_t observed_after_ = 0;
    std::optional<std::uint64_t> watch_;
    DetailSubject subject_{};
    std::optional<ActiveInteractionView> interaction_;
    std::optional<std::uint64_t> retired_;
    std::uint64_t epoch_ = 0;
    std::uint64_t steps_ = 0;
    std::uint64_t reset_revision_ = 0;
    bool reset_ = false;
    bool navigation_baseline_ = false;
    std::optional<LiveNavigation> navigation_;
    std::optional<BoardNotice> notice_;
    std::vector<Fact> facts_;
    mutable std::vector<Identity> scratch_old_ids_;
    mutable std::vector<Identity> scratch_moved_items_;
    mutable FlatMap<Identity, BoardLoc> scratch_old_locs_;
};

} // namespace neon
