#include "session/service/session.hpp"

#include "checkpoint/fn/admit_checkpoint.hpp"

namespace serakki::inline next {
    namespace {
        // Refusal codes of session commands (`EngineErrorCode`).
        constexpr std::uint32_t invalid_runtime = 0x00020001, cheat_mode_disabled = 0x00030002,
                                runtime_not_empty = 0x00050002;
    } // namespace

    Session::Session(std::unique_ptr<const Config> config, SessionPreferences preferences)
        : config_(std::move(config)), world_(journal_, *config_), preferences_(preferences), staged_(preferences) {
    }

    Session::Session(std::unique_ptr<const Config> config, std::array<std::uint32_t, 4> random, SessionPreferences preferences)
        : Session(std::move(config), preferences) {
        SK_ASSERT(config_->startup().time.has_value());
        random_ = random;
        admission_pending_ = true;
        State empty;
        empty.time = config_->startup().time->minutes();
        if (config_->default_playlist_uid() != 0)
            empty.current_playlist_uid = config_->default_playlist_uid();
        world_.import(empty);
    }

    Session::Session(std::unique_ptr<const Config> config, const Checkpoint &checkpoint, SessionPreferences preferences)
        : Session(std::move(config), preferences) {
        world_.import(checkpoint.state);
        random_ = checkpoint.random;
        sequence_ = checkpoint.sequence;
        issuer_ = IdentityIssuer{checkpoint.identity_cursor};
    }

    template <class Result, class Operation> Settlement<Result> Session::transact(Operation operation) {
        const auto original = world_.places().current;
        const bool admission = admission_pending_;
        staged_ = preferences_;
        events_.clear();
        std::expected<Result, Failure> outcome = operation();
        if (outcome && issuer_.exhausted())
            outcome = std::unexpected{BareFailure{invalid_runtime}};
        if (outcome)
            world_.settle_previous(original);
        if (outcome && admission_pending_) {
            world_.export_state(image_, true);
            if (auto refusal = admit_world(image_, *config_))
                outcome = std::unexpected{std::move(*refusal)};
            else
                admission_pending_ = false;
        }
        if (!outcome) {
            journal_.abort();
            issuer_.settle();
            admission_pending_ = admission;
            events_.clear();
            return {{}, std::move(outcome)};
        }
        if (const auto current = world_.places().current; current != original)
            events_.emplace_back(CurrentSpaceChanged{original, current, {}});
        const bool changed = journal_.touched() || !events_.empty();
        journal_.commit();
        if (changed)
            ++sequence_;
        preferences_ = staged_;
        return {std::move(events_), std::move(outcome)};
    }

    Settlement<std::monostate> Session::set_preferences(SessionPreferences preferences) {
        return transact<std::monostate>([&]() -> std::expected<std::monostate, Failure> {
            staged_ = preferences;
            if (preferences.cheats) {
                auto clock = world_.clock();
                clock.cheats_ever_enabled = true;
                world_.update_clock(clock);
            }
            return {};
        });
    }

    Settlement<bool> Session::acknowledge_entry() {
        return transact<bool>([&]() -> std::expected<bool, Failure> {
            auto clock = world_.clock();
            const bool fresh = !clock.entry_seen;
            clock.entry_seen = true;
            world_.update_clock(clock);
            return fresh;
        });
    }

    Settlement<CheatState> Session::set_speed_up(bool enabled) {
        return transact<CheatState>([&]() -> std::expected<CheatState, Failure> {
            auto clock = world_.clock();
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
            auto clock = world_.clock();
            clock.time = *time;
            world_.update_clock(clock);
            return {};
        });
    }

    Settlement<std::monostate> Session::start_game() {
        return transact<std::monostate>([&]() -> std::expected<std::monostate, Failure> {
            if (world_.places().current != 0 || world_.item_count() != 0 || world_.space_count() != 0) {
                FailureFields fields;
                fields.item_count = world_.item_count();
                return std::unexpected{ReferencedFailure{runtime_not_empty, std::move(fields)}};
            }
            // A Space initialized while no Space is current is admitted with the whole world.
            admission_pending_ = true;
            const auto &startup = config_->startup();
            for (const auto definition : startup.initial_spaces) {
                const auto space = world_.initialize_space(definition, issuer_);
                if (!space)
                    return std::unexpected{space.error()};
                events_.emplace_back(SpaceReset{*space, config_->spaces()[definition].uid});
            }
            world_.navigate(world_.root_space(startup.current_space_uid));
            return {};
        });
    }

    Checkpoint Session::checkpoint(bool exact) const {
        Checkpoint result;
        result.sequence = sequence_;
        result.identity_cursor = issuer_.cursor();
        result.random = random_;
        world_.export_state(result.state, exact);
        return result;
    }
} // namespace serakki::inline next
