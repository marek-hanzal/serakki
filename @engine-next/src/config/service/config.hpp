#pragma once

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
        std::uint32_t counter = absent_slot;
        CounterValue value;
        CounterBounds bounds;
    };

    struct IntervalDefinition {
        Uid uid = 0;
        std::uint64_t period_ms = 0;
    };

    struct ItemDefinition {
        Uid uid = 0;
        const config::Item *source = nullptr;
        // UID order; the last authored row of a UID wins.
        std::vector<DefaultCounter> counters;
        // Declared group slots, ascending and distinct.
        std::vector<std::uint32_t> groups;
        // Intervals in UID order: the receipt order of a schedule.
        std::vector<IntervalDefinition> intervals;
        std::vector<std::uint32_t> recipes;
        // A birth of this definition fails as a runtime fault: an interval has no
        // UID or a period beyond safe integers.
        bool birth_faulty = false;
        // Fresh Items of this definition admit: declared Counters and periods of at least 100 ms.
        bool defaults_valid = false;
    };

    struct BoardSpawn {
        std::uint32_t x = 0, y = 0;
        Uid item_uid = 0;
        std::uint32_t item = absent_slot;
    };

    struct SpaceDefinition {
        Uid uid = 0;
        std::uint8_t width = 0, height = 0;
        Uid atmosphere_uid = 0;
        std::uint32_t atmosphere = absent_slot;
        // Row bit x is set for every enabled cell.
        std::array<std::uint64_t, 64> enabled{};
        std::vector<BoardSpawn> board;
        // A spawn without an Item UID: initializing this Space fails as a runtime fault.
        bool board_faulty = false;
        // Every spawn names a valid definition in a distinct enabled cell.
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
        std::vector<PhaseDefinition> phases;
    };

    struct RecipeDefinition {
        Uid uid = 0;
        std::uint32_t owner = absent_slot;
        const config::ProductionLine *source = nullptr;
    };

    // An Item-local Condition; its program compiles with the gameplay owners.
    struct ConditionDefinition {
        Uid uid = 0;
        std::uint32_t owner = absent_slot;
        const config::Condition *source = nullptr;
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
        [[nodiscard]] std::uint32_t condition(Uid uid) const noexcept;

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
        [[nodiscard]] std::span<const ConditionDefinition> conditions() const noexcept {
            return conditions_;
        }
        [[nodiscard]] std::span<const Uid> counters() const noexcept {
            return counters_;
        }
        [[nodiscard]] const Startup &startup() const noexcept {
            return startup_;
        }
        // The playlist of a new world, declared or not; 0 without music.
        [[nodiscard]] Uid default_playlist_uid() const noexcept {
            return default_playlist_uid_;
        }
        [[nodiscard]] const config::CoreConfig &source() const noexcept {
            return source_;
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
        std::vector<ConditionDefinition> conditions_;
        std::vector<Uid> counters_, groups_, playlists_;
        Startup startup_;
        Uid default_playlist_uid_ = 0;
        Index items_index_, spaces_index_, atmospheres_index_, counters_index_, groups_index_, playlists_index_,
            recipes_index_, conditions_index_;
    };
} // namespace serakki::inline next
