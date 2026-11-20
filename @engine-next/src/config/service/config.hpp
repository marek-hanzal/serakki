#pragma once

#include "config/schema/condition_program.hpp"
#include "config/schema/core_config.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"

#include <array>
#include <boost/unordered/unordered_flat_map.hpp>
#include <cstdint>
#include <expected>
#include <memory>
#include <optional>
#include <span>
#include <vector>

namespace serakki::inline next {
    // A dense definition address; `absent_slot` marks a reference to an undeclared UID.
    inline constexpr std::uint32_t absent_slot = ~std::uint32_t{0};

    struct DefaultCounter {
        Uid uid = 0;
        CounterValue value;
        CounterBounds bounds;
    };

    struct IntervalDefinition {
        Uid uid = 0;
        std::uint64_t period_ms = 0;
        // The interval's position in the authored list, its firing order.
        std::uint32_t authored = 0;
    };

    struct ItemDefinition {
        Uid uid = 0;
        const config::Item *source = nullptr;
        // UID order; the last authored row of a UID wins.
        std::vector<DefaultCounter> counters;
        // Declared Group slots, ascending and distinct; undeclared memberships are dropped.
        std::vector<std::uint32_t> groups;
        // Intervals in UID order: the receipt order of a schedule.
        std::vector<IntervalDefinition> intervals;
        // Indexes into `intervals` in authored order: the order intervals fire.
        std::vector<std::uint32_t> firing;
        // A period below 100 ms: every turn of an Item of this definition faults.
        bool timer_faulty = false;
        // A birth of this definition fails as a runtime fault: an interval has no
        // UID or a period beyond safe integers.
        bool birth_faulty = false;
        // Fresh Items admit: declared Counters and periods of at least 100 ms;
        // a birth of any other definition owes world admission.
        bool defaults_valid = false;
    };

    struct BoardSpawn {
        std::uint32_t x = 0, y = 0;
        Uid item_uid = 0;
        std::uint32_t item = absent_slot;
    };

    struct SpaceDefinition {
        Uid uid = 0;
        const config::Space *source = nullptr;
        std::uint8_t width = 0, height = 0;
        // The atmosphere a Space instance shows without an override.
        Uid atmosphere_uid = 0;
        // Row bit x is set for every enabled cell.
        std::array<std::uint64_t, 64> enabled{};
        std::vector<BoardSpawn> board;
        // A spawn without an Item UID: initializing this Space fails as a runtime fault.
        bool board_faulty = false;
        // Every spawn names a valid definition in a distinct enabled cell; any other
        // initial Board owes world admission.
        bool initial_board_valid = false;

        [[nodiscard]] bool enabled_cell(std::uint64_t x, std::uint64_t y) const noexcept {
            return x < width && y < height && (enabled[y] >> x & 1) != 0;
        }
    };

    struct PhaseDefinition {
        Uid uid = 0;
        GameTime time;
    };

    struct AtmosphereDefinition {
        Uid uid = 0;
        // Authored order: the active phase is the last one whose time has come.
        std::vector<PhaseDefinition> phases;
    };

    struct RecipeDefinition {
        Uid uid = 0;
        std::uint32_t owner = absent_slot;
        // A Job of this Line runs only on steps whose runWhile Condition holds; 0 runs always.
        Uid run_while = 0;
        const config::ProductionLine *source = nullptr;
    };

    struct Startup {
        Uid current_space_uid = 0;
        std::uint32_t current_space = absent_slot;
        // Absent when the authored start time is outside the day: new worlds fail at creation.
        std::optional<GameTime> time;
        std::vector<std::uint32_t> initial_spaces;
    };

    // The immutable compiled configuration of one session. Compilation refuses a
    // configuration only for faults the contract never defers; dangling
    // references stay as absent slots and fail where they are used.
    class Config {
      public:
        struct Refusal {
            std::uint32_t code = 0;
        };

        [[nodiscard]] static std::expected<std::unique_ptr<const Config>, Refusal> compile(config::CoreConfig source);

        [[nodiscard]] std::uint32_t item(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t space(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t atmosphere(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t counter(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t group(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t playlist(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t recipe(Uid uid) const noexcept;
        // The compiled Condition with this UID, or null.
        [[nodiscard]] const ConditionProgram *condition(Uid uid) const noexcept;
        [[nodiscard]] std::uint32_t group_count() const noexcept {
            return static_cast<std::uint32_t>(groups_index_.size());
        }
        // Whether an Item definition declares a Group.
        [[nodiscard]] bool in_group(std::uint32_t item, std::uint32_t group) const noexcept;
        // Whether an Item of a definition matches an authored selector by authored
        // membership: an undeclared Group still matches the Items that list it,
        // and a missing Item definition matches nothing. Materials, Moves and
        // interaction rules select this way; Conditions select by declared Groups.
        [[nodiscard]] bool matches(const config::Selector &selector, std::uint32_t item) const;
        // The definitions whose authored Groups list a Group UID, declared or not, in
        // slot order: the definitions an authored Group selector matches.
        [[nodiscard]] std::span<const std::uint32_t> authored_members(Uid group) const noexcept;
        // Whether an Item of a definition matches a compiled selector.
        [[nodiscard]] bool selects(const Selector &selector, std::uint32_t item) const noexcept {
            return selector.kind == Selector::Kind::any ||
                   (selector.kind == Selector::Kind::item ? selector.slot == item : in_group(item, selector.slot));
        }

        [[nodiscard]] std::span<const ItemDefinition> items() const noexcept {
            return items_;
        }
        [[nodiscard]] std::span<const SpaceDefinition> spaces() const noexcept {
            return spaces_;
        }
        [[nodiscard]] std::span<const AtmosphereDefinition> atmospheres() const noexcept {
            return atmospheres_;
        }
        [[nodiscard]] std::span<const RecipeDefinition> recipes() const noexcept {
            return recipes_;
        }
        [[nodiscard]] const Startup &startup() const noexcept {
            return startup_;
        }
        // The playlist of a new world, declared or not; 0 without music.
        [[nodiscard]] Uid default_playlist_uid() const noexcept {
            return default_playlist_uid_;
        }

      private:
        using Index = boost::unordered_flat_map<Uid, std::uint32_t>;
        struct Compilation;

        explicit Config(config::CoreConfig source) : source_(std::move(source)) {
        }

        static std::uint32_t find(const Index &index, Uid uid) noexcept;

        config::CoreConfig source_;
        std::vector<ItemDefinition> items_;
        std::vector<SpaceDefinition> spaces_;
        std::vector<AtmosphereDefinition> atmospheres_;
        std::vector<RecipeDefinition> recipes_;
        std::vector<ConditionProgram> conditions_;
        Startup startup_;
        Uid default_playlist_uid_ = 0;
        // Declared Counters, Groups and playlists map to their declaration ordinal.
        Index items_index_, spaces_index_, atmospheres_index_, counters_index_, groups_index_, playlists_index_,
            recipes_index_, conditions_index_;
        boost::unordered_flat_map<Uid, std::vector<std::uint32_t>> authored_members_;
    };
} // namespace serakki::inline next
