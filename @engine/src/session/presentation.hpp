#pragma once

#include "board-view/schema/notice.hpp"
#include "detail-subject/schema/subject.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"
#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "item-reference/schema/board.hpp"
#include "kernel/flat_map.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <variant>
#include <vector>
#include <utility>

namespace serakki {
namespace board {
namespace observation {
struct Board;
}  // namespace observation
namespace view {
struct View;
}  // namespace view
}  // namespace board
}  // namespace serakki

namespace serakki::runtime {
class Runtime;
}

namespace serakki::record {
class Records;
}

namespace serakki::presentation::hint {
struct Hint;
}

namespace neon {

class Presentation {
  public:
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
        serakki::identity::Identity owner = 0;
        serakki::uid::Uid recipe = 0;
    };
    struct MatConsumedFact {
        serakki::identity::Identity source = 0;
        serakki::identity::Identity owner = 0;
        serakki::uid::Uid item_uid = 0;
    };
    struct MoveContactFact {
        serakki::item::reference::Board source{};
        serakki::item::reference::Board target{};
    };
    struct PlaceOriginFact {
        struct Origin {
            serakki::identity::Identity item = 0;
            serakki::board::location::Location location{};
        };
        serakki::item::reference::Board item{};
        std::optional<Origin> origin;
    };
    struct AudioFact {
        static constexpr std::uint8_t kBaseStrengthQuarters = 4;

        Sound event = Sound::job_started;
        std::uint8_t strength_quarters = kBaseStrengthQuarters;
    };

    using FactPayload =
        std::variant<ProdStartedFact, MatConsumedFact, MoveContactFact, PlaceOriginFact, AudioFact>;

    struct Fact {
        std::uint64_t sequence = 0;
        serakki::identity::Identity space = 0;
        FactPayload payload;
    };

    struct LiveNavigation {
        std::uint64_t sequence;
        bool initialized;
    };

    struct Delta {
        std::uint64_t steps = 0;
        std::optional<serakki::detail::subject::Subject> subject;
        std::optional<serakki::interaction::view::Invalidation> invalidation;
        std::optional<LiveNavigation> navigation;
        std::optional<serakki::board::view::Notice> notice;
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
    [[nodiscard]] const std::optional<serakki::interaction::view::View> &interaction() const noexcept {
        return interaction_;
    }
    [[nodiscard]] bool has_board_facts() const noexcept { return observation_.has_value() && !facts_.empty(); }
    [[nodiscard]] bool pending() const noexcept {
        return reset_ || navigation_.has_value() || !facts_.empty();
    }
    [[nodiscard]] bool is_retired(std::uint64_t id) const noexcept {
        return retired_.has_value() && id <= *retired_;
    }

    [[nodiscard]] serakki::interaction::view::Invalidation check_invalidation(const serakki::runtime::Runtime &world) const noexcept;

    [[nodiscard]] Delta prepare_delta(
        const serakki::runtime::Runtime &world,
        serakki::identity::Identity before_cur,
        serakki::uid::Uid before_def,
        serakki::identity::Identity base_cursor,
        const serakki::record::Records &records,
        std::span<const std::uint32_t> published,
        std::uint64_t next_seq,
        std::uint64_t steps,
        serakki::uid::Uid home_uid
    ) const;

    void apply_delta(Delta delta) noexcept;

    void set_selection(
        std::uint64_t rev,
        std::optional<std::uint64_t> obs,
        std::optional<std::uint64_t> watch,
        serakki::identity::Identity target,
        std::uint64_t cur_seq
    );
    void set_target(std::uint64_t id, std::uint64_t rev, std::optional<serakki::interaction::view::Target> tgt);
    void started_interaction(serakki::interaction::view::View inter) noexcept { interaction_ = std::move(inter); }
    void retire_interaction(std::uint64_t id) noexcept;
    void consume(
        std::uint64_t through_seq,
        std::uint64_t rev,
        std::uint64_t reset_rev,
        std::optional<std::uint64_t> nav_seq
    );
    void reset();

    [[nodiscard]] bool observes_board() const noexcept { return observation_.has_value(); }
    [[nodiscard]] std::optional<std::uint64_t> watch_id() const noexcept { return watch_; }
    [[nodiscard]] const serakki::detail::subject::Subject &watched_subject() const noexcept { return subject_; }
    [[nodiscard]] const std::optional<serakki::board::view::Notice> &board_notice() const noexcept { return notice_; }

    /*
     * Selects the pending facts visible from the previous and current
     * Board. Without a Board observation, only a watched owner's Job
     * start can reach the host.
     */
    [[nodiscard]] std::vector<serakki::presentation::hint::Hint> select_hints(
        const serakki::runtime::Runtime &world, const serakki::board::view::View *board, const serakki::board::observation::Board *previous
    ) const;

  private:
    std::uint64_t revision_ = 0;
    std::optional<std::uint64_t> observation_;
    std::uint64_t observed_after_ = 0;
    std::optional<std::uint64_t> watch_;
    serakki::detail::subject::Subject subject_{};
    std::optional<serakki::interaction::view::View> interaction_;
    std::optional<std::uint64_t> retired_;
    std::uint64_t epoch_ = 0;
    std::uint64_t steps_ = 0;
    std::uint64_t reset_revision_ = 0;
    bool reset_ = false;
    bool navigation_baseline_ = false;
    std::optional<LiveNavigation> navigation_;
    std::optional<serakki::board::view::Notice> notice_;
    std::vector<Fact> facts_;
    mutable std::vector<serakki::identity::Identity> scratch_old_ids_;
    mutable std::vector<serakki::identity::Identity> scratch_moved_items_;
    mutable FlatMap<serakki::identity::Identity, serakki::board::location::Location> scratch_old_locs_;
};

} // namespace neon
