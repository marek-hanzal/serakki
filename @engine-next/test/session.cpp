#include "checkpoint/fn/admit_checkpoint.hpp"
#include "session/service/session.hpp"
#include "support/check.hpp"
#include "wire/fn/codec.hpp"

#include <vector>

using namespace serakki::next;
using serakki::next::test::require;

namespace {
    // Two root Spaces: a Board with two Items of one definition carrying a
    // Counter and an interval, and an empty Board.
    config::CoreConfig world(std::vector<config::BoardCell> board) {
        using namespace config;
        CoreConfig value;
        value.counters = {{5}};
        value.start = {720, 4, {4, 6}};
        Item item;
        item.uid = 16;
        item.artwork = {1, {}};
        item.counters = std::vector<InitialCounter>{{0.0, 10.0, 5, 2.5}};
        item.interval = std::vector<Interval>{IntervalSequence{{}, 50, 700, std::nullopt}};
        value.items.entries.emplace_back(16, std::move(item));
        value.spaces.push_back({4, 8, 8, {{0, 0}}, std::move(board), 2});
        value.spaces.push_back({6, 4, 4, {}, {}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        value.music = Music{7, {{{7, Playlist{}}}}};
        return value;
    }

    std::unique_ptr<const Config> compiled(config::CoreConfig source) {
        auto result = Config::compile(std::move(source));
        require(result.has_value(), "A valid test configuration was refused");
        return std::move(*result);
    }

    std::vector<std::byte> bytes(const Checkpoint &checkpoint) {
        Writer output;
        encode(output, checkpoint);
        return {output.bytes().begin(), output.bytes().end()};
    }

    std::uint32_t code(const Failure &failure) {
        return std::visit([](const auto &entry) { return entry.code; }, failure);
    }

    constexpr std::array<std::uint32_t, 4> seed{1, 2, 3, 4};

    // Starting builds every initial Space with its Board, reports them in order
    // and navigates home; a save restores to the same world.
    void start_and_restore() {
        Session session(compiled(world({{1, 1, 16}, {2, 3, 16}})), seed, {});
        const auto started = session.start_game();
        require(started.outcome.has_value(), "A valid world refused to start");
        require(started.events.size() == 3, "Starting must report two Space resets and one navigation");
        const auto *home = std::get_if<SpaceReset>(&started.events[0]);
        const auto *other = std::get_if<SpaceReset>(&started.events[1]);
        const auto *navigation = std::get_if<CurrentSpaceChanged>(&started.events[2]);
        require(home && other && navigation, "Start facts lost their order");
        require(home->space_uid == 4 && other->space_uid == 6, "Start facts lost the initial Space order");
        require(navigation->previous_space == 0 && navigation->current_space == home->space,
                "Starting must navigate to the home Space");
        require(session.world().item_count() == 2 && session.world().space_count() == 2,
                "Starting lost initial Board Items or Spaces");
        require(session.sequence() == 1, "A changing command must advance the sequence once");

        const auto saved = session.checkpoint(false);
        require(saved.state.current_playlist_uid == 7, "A new world must start on the default playlist");
        require(saved.state.items.size() == 2 && saved.state.items[0].counters &&
                    saved.state.items[0].schedule &&
                    saved.state.items[0].schedule->entries.front().second.remaining_ms == 700,
                "A born Item lost its definition defaults");
        const auto &config = session.config();
        require(!admit_checkpoint(saved, config), "A started world's own save was refused");
        Session restored(compiled(world({{1, 1, 16}, {2, 3, 16}})), saved, {});
        require(bytes(restored.checkpoint(false)) == bytes(saved), "Restore lost part of the saved world");
    }

    // A refused command leaves the World, the sequence and the facts as they were
    // but never reissues its identities.
    void refusal_rolls_back() {
        Session session(compiled(world({{1, 1, 16}})), seed, {});
        require(session.start_game().outcome.has_value(), "A valid world refused to start");
        const auto before = bytes(session.checkpoint(true));
        const auto again = session.start_game();
        require(!again.outcome && code(again.outcome.error()) == 0x00050002 && again.events.empty(),
                "A second start must be refused as a non-empty runtime");
        require(bytes(session.checkpoint(true)) == before && session.sequence() == 1,
                "A refused command changed the world");

        // The disabled cell (0, 0) fails world admission after the whole Board is built.
        Session invalid(compiled(world({{1, 1, 16}, {0, 0, 16}})), seed, {});
        const auto refused = invalid.start_game();
        require(!refused.outcome && code(refused.outcome.error()) == 0x00020002,
                "An unavailable initial cell must fail world admission");
        require(invalid.world().item_count() == 0 && invalid.world().space_count() == 0 &&
                    invalid.world().places().current == 0,
                "A refused start left a partial world");
        require(invalid.identity_cursor() == 6, "Identities of a refused command must stay issued");

        Session missing(compiled(world({{1, 1, 99}})), seed, {});
        const auto unknown = missing.start_game();
        require(!unknown.outcome && code(unknown.outcome.error()) == 0x00060002,
                "A missing initial Item definition must be refused as not found");
    }

    // Cheat preferences mark the world, and world time requires the committed Cheat mode.
    void preferences_and_cheats() {
        Session session(compiled(world({})), seed, {});
        const auto locked = session.set_world_time(60);
        require(!locked.outcome && code(locked.outcome.error()) == 0x00030002,
                "World time without Cheat mode must be refused");
        require(session.set_preferences({false, true}).outcome.has_value(), "Preferences were refused");
        require(session.world().clock().cheats_ever_enabled, "Enabling cheats must mark the world");
        require(session.set_world_time(60.5).outcome.has_value(), "World time in Cheat mode was refused");
        require(session.world().clock().time.minutes() == 60.5, "World time was not assigned");
        const auto outside = session.set_world_time(1440);
        require(!outside.outcome && code(outside.outcome.error()) == 0x00020001,
                "World time outside the day must be refused");
        const auto entry = session.acknowledge_entry();
        const auto repeated = session.acknowledge_entry();
        require(entry.outcome && *entry.outcome && repeated.outcome && !*repeated.outcome,
                "Only the first entry acknowledgement is fresh");
        const auto sequence = session.sequence();
        require(session.set_speed_up(false).outcome.has_value() && session.sequence() == sequence,
                "An unchanged command must not advance the sequence");
    }
} // namespace

void run_session_tests() {
    start_and_restore();
    refusal_rolls_back();
    preferences_and_cheats();
}
