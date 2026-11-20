#include "session/service/session.hpp"

#include "apply/fn/start_game.hpp"
#include "checkpoint/fn/admit_checkpoint.hpp"
#include "checkpoint/fn/world_image.hpp"
#include "receipt/fn/project_receipts.hpp"
#include "simulation/fn/advance.hpp"
#include "apply/fn/production_command.hpp"
#include "world/service/world_read.hpp"
#include "failure/constant/failure_code.hpp"
#include "numeric/constant/safe_integer.hpp"

namespace serakki::inline next {
    using namespace failure_code;

    Session::Session(std::unique_ptr<const Config> config, Random::Words random, std::uint64_t sequence,
                     Identity cursor, SessionPreferences preferences)
        : config_(std::move(config)), world_(journal_, *config_), issuer_(cursor), random_(random), candidate_(random),
          preferences_(preferences), staged_(preferences), sequence_(sequence) {
    }

    Session::Session(std::unique_ptr<const Config> config, Random::Words random, SessionPreferences preferences)
        : Session(std::move(config), random, 0, 0, preferences) {
        SK_ASSERT(config_->startup().time.has_value());
        world_.update_clock({*config_->startup().time, config_->default_playlist_uid()});
        world_.request_admission();
        journal_.commit();
    }

    Session::Session(std::unique_ptr<const Config> config, const Checkpoint &checkpoint, SessionPreferences preferences)
        : Session(std::move(config), checkpoint.random, checkpoint.sequence, checkpoint.identity_cursor, preferences) {
        import_state(world_, checkpoint.state);
        journal_.commit();
    }

    template <class Result, class Operation> Settlement<Result> Session::transact(Operation operation, bool history) {
        const auto original = world_.read().places().current;
        const auto base = issuer_.cursor();
        staged_ = preferences_;
        candidate_ = random_.fork();
        receipts_.clear();
        std::expected<Result, Failure> outcome = operation();
        // An exhausted cursor refuses at issuance, before any later refusal.
        if (issuer_.exhausted())
            outcome = std::unexpected{BareFailure{invalid_runtime}};
        if (outcome && history)
            world_.settle_previous(original);
        // Settling the admission mark alone changes nothing a reader sees.
        const bool touched = journal_.touched();
        if (outcome && world_.read().clock().admission_pending) {
            export_state(world_, image_, true);
            if (auto refusal = admit_world(image_, *config_))
                outcome = std::unexpected{std::move(*refusal)};
            else
                world_.request_admission(false);
        }
        std::vector<Event> events;
        if (outcome)
            project_receipts(receipts_, world_.read(), base, original, events);
        const bool changed = outcome && (touched || !events.empty() || candidate_.words() != random_.words());
        if (changed && sequence_ == safe_integer)
            outcome = std::unexpected{BareFailure{invalid_runtime}};
        if (!outcome) {
            journal_.abort();
            issuer_.settle();
            return {{}, std::move(outcome)};
        }
        journal_.commit();
        if (changed)
            ++sequence_;
        preferences_ = staged_;
        random_ = candidate_.fork();
        return {std::move(events), std::move(outcome)};
    }

    Settlement<std::monostate> Session::set_preferences(SessionPreferences preferences) {
        return transact<std::monostate>([&]() -> std::expected<std::monostate, Failure> {
            staged_ = preferences;
            if (preferences.cheats) {
                auto clock = world_.read().clock();
                clock.cheats_ever_enabled = true;
                world_.update_clock(clock);
            }
            return {};
        });
    }

    Settlement<bool> Session::acknowledge_entry() {
        return transact<bool>([&]() -> std::expected<bool, Failure> {
            auto clock = world_.read().clock();
            const bool fresh = !clock.entry_seen;
            clock.entry_seen = true;
            world_.update_clock(clock);
            return fresh;
        });
    }

    Settlement<CheatState> Session::set_speed_up(bool enabled) {
        return transact<CheatState>([&]() -> std::expected<CheatState, Failure> {
            auto clock = world_.read().clock();
            clock.speed_up = enabled;
            world_.update_clock(clock);
            return CheatState{clock.cheats_ever_enabled, clock.speed_up};
        });
    }

    Settlement<std::monostate> Session::set_world_time(double minutes) {
        return transact<std::monostate>([&]() -> std::expected<std::monostate, Failure> {
            if (!preferences_.cheats)
                return std::unexpected{BareFailure{cheat_mode_disabled}};
            const auto time = GameTime::admit(minutes);
            if (!time)
                return std::unexpected{BareFailure{invalid_runtime}};
            auto clock = world_.read().clock();
            clock.time = *time;
            world_.update_clock(clock);
            return {};
        });
    }

    Settlement<std::monostate> Session::start_game() {
        return transact<std::monostate>([&] {
            return next::start_game(world_, issuer_, receipts_);
        });
    }

    template <class Result, class Command> Settlement<Result> Session::play(Command command) {
        return transact<Result>([&] {
            ApplyContext context{world_, journal_, issuer_, candidate_, receipts_};
            return command(context);
        });
    }

    Settlement<JobState> Session::tool_start(Identity owner, Uid line) {
        return play<JobState>([&](ApplyContext &context) { return next::tool_start(context, owner, line); });
    }

    Settlement<bool> Session::tool_cancel(Identity owner, Identity job) {
        return play<bool>([&](ApplyContext &context) { return next::tool_cancel(context, owner, job); });
    }

    Settlement<JobState> Session::player_start(Identity owner, Uid owner_uid, const Location &location, Uid line) {
        return play<JobState>([&](ApplyContext &context) {
            return next::player_start(context, owner, owner_uid, location, line);
        });
    }

    Settlement<bool> Session::player_cancel(Identity owner, Uid owner_uid, const Location &location, Identity job) {
        return play<bool>([&](ApplyContext &context) {
            return next::player_cancel(context, owner, owner_uid, location, job);
        });
    }

    Settlement<std::uint64_t> Session::advance(std::uint64_t steps) {
        return transact<std::uint64_t>(
            [&]() -> std::expected<std::uint64_t, Failure> {
                if (steps > 6000)
                    return std::unexpected{BareFailure{invalid_message}};
                ApplyContext context{world_, journal_, issuer_, candidate_, receipts_};
                return next::advance(context, steps);
            },
            false
        );
    }

    Checkpoint Session::checkpoint(bool exact) const {
        Checkpoint result;
        result.sequence = sequence_;
        result.identity_cursor = issuer_.cursor();
        result.random = random_.words();
        export_state(world_, result.state, exact);
        return result;
    }
} // namespace serakki::inline next
