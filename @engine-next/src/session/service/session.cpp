// long-file: 344 lines; one owner: the session's command transaction and the commands it wraps, which share its staged preferences, stream, lease and receipts.
#include "session/service/session.hpp"

#include <algorithm>

#include "apply/fn/start_game.hpp"
#include "checkpoint/fn/admit_checkpoint.hpp"
#include "checkpoint/fn/world_image.hpp"
#include "receipt/fn/project_receipts.hpp"
#include "simulation/fn/advance.hpp"
#include "apply/fn/production_command.hpp"
#include "apply/fn/reference.hpp"
#include "tool/fn/cheat.hpp"
#include "tool/fn/studio.hpp"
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
        const Presentation::Found found{original, world_.read().space_definition(original)};
        const auto base = issuer_.cursor();
        staged_ = preferences_;
        candidate_ = random_.fork();
        read_only_ = false;
        installed_.reset();
        retiring_.reset();
        invalidation_.reset();
        receipts_.clear();
        steps_ = 0;
        std::expected<Result, Failure> outcome = operation();
        // An exhausted cursor refuses at issuance, before any later refusal.
        if (issuer_.exhausted())
            outcome = std::unexpected{BareFailure{invalid_runtime}};
        if (outcome)
            invalidate_lease();
        if (outcome && history && !read_only_)
            world_.settle_previous(original);
        // Settling the admission mark alone changes nothing a reader sees.
        const bool touched = journal_.touched();
        if (outcome && !read_only_ && world_.read().clock().admission_pending) {
            export_state(world_, image_, true);
            if (auto refusal = admit_world(image_, *config_))
                outcome = std::unexpected{std::move(*refusal)};
            else {
                world_.request_admission(false);
                // An admitted initial Board holds one Item per cell: its grid follows its members again.
                for (const auto row : world_.read().spaces())
                    world_.rebuild_grid(row);
            }
        }
        std::vector<Event> events;
        if (outcome && !read_only_)
            project_receipts(receipts_, world_.read(), base, original, events);
        const bool changed = outcome && (touched || !events.empty() || candidate_.words() != random_.words());
        if (changed && sequence_ == safe_integer)
            outcome = std::unexpected{BareFailure{invalid_runtime}};
        std::optional<Presentation::Delta> delta;
        if (outcome) {
            // The presentation compares the World this command found with the one it commits.
            const Snapshot started(journal_);
            auto prepared = presentation_.prepare(
                world_.read(started), found, world_.read(), events,
                read_only_ ? std::span<const Receipt>{} : receipts_.receipts(), sequence_ + (changed ? 1 : 0), steps_
            );
            if (prepared)
                delta = std::move(*prepared);
            else
                outcome = std::unexpected{std::move(prepared.error())};
        }
        if (!outcome) {
            journal_.abort();
            issuer_.settle();
            retire_interaction();
            return {{}, std::move(outcome)};
        }
        journal_.commit();
        if (changed)
            ++sequence_;
        preferences_ = staged_;
        random_ = candidate_.fork();
        if (invalidation_ && lease_) {
            lease_->invalidated = *invalidation_;
            lease_->hold = 0;
        }
        presentation_.commit(std::move(*delta));
        if (installed_) {
            lease_ = std::move(installed_);
            retiring_.reset();
        }
        retire_interaction();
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
        return play<std::monostate>([&](ApplyContext &context) { return next::start_game(context); });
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

    Settlement<ActivationResult> Session::activate_item(const ItemReference &item) {
        return play<ActivationResult>([&](ApplyContext &context) {
            const auto result = next::activate_item(context, item);
            read_only_ = result && *result != ActivationResult::accepted;
            return result;
        });
    }

    Settlement<StateItem> Session::spawn_item(Uid item, const std::optional<Location> &origin) {
        return play<StateItem>([&](ApplyContext &context) {
            return next::spawn_item(context, item, origin, preferences_.cheats);
        });
    }

    Settlement<StateItem> Session::remove_item(const ItemReference &item) {
        return play<StateItem>([&](ApplyContext &context) {
            return next::remove_item(context, item, preferences_.cheats);
        });
    }

    Settlement<std::monostate> Session::show_space(Identity space) {
        return play<std::monostate>([&](ApplyContext &context) { return next::show_space(context, space); });
    }

    Settlement<Relocation> Session::relocate_item(Identity item, const Location &location) {
        return play<Relocation>([&](ApplyContext &context) { return next::relocate_item(context, item, location); });
    }

    Settlement<std::monostate> Session::reset_space(Identity space, Uid definition) {
        return play<std::monostate>([&](ApplyContext &context) { return next::reset_space(context, space, definition); });
    }

    void Session::invalidate_lease() {
        if (!lease_ || lease_->invalidated != Lease::Invalidated::none)
            return;
        const auto read = world_.read();
        const auto row = read.item_row(lease_->source.item);
        auto found = Lease::Invalidated::none;
        if (row == no_row || read.config().items()[read.item_core(row).definition].uid != lease_->source.uid)
            found = Lease::Invalidated::unavailable;
        else if (!seen_as(read, row, lease_->source.uid, lease_->source.location))
            found = Lease::Invalidated::moved;
        else if (lease_->hold != 0 && read.item_hold(row) != lease_->hold)
            found = Lease::Invalidated::unavailable;
        if (found == Lease::Invalidated::none)
            return;
        if (lease_->hold != 0 && row != no_row && read.item_hold(row) == lease_->hold)
            world_.hold_item(row, 0);
        invalidation_ = found;
    }

    void Session::retire_interaction() {
        if (!retiring_)
            return;
        const auto id = *retiring_;
        retiring_.reset();
        if (lease_ && lease_->id == id && lease_->hold != 0) {
            const auto row = world_.read().item_row(lease_->source.item);
            if (row != no_row && world_.read().item_hold(row) == lease_->hold) {
                world_.hold_item(row, 0);
                journal_.commit();
                ++sequence_;
            }
        }
        retired_ = std::max(retired_.value_or(0), id);
        if (lease_ && lease_->id == id)
            lease_.reset();
    }

    Settlement<bool> Session::start_interaction(std::uint64_t id, const ItemReference &source) {
        return transact<bool>([&]() -> std::expected<bool, Failure> {
            if (retired_ && id <= *retired_) {
                read_only_ = true;
                return false;
            }
            if (lease_) {
                FailureFields fields;
                fields.item_id = source.item;
                return std::unexpected{Failure{ReferencedFailure{interaction_busy, std::move(fields)}}};
            }
            retiring_ = id;
            const auto read = world_.read();
            const auto row = read.item_row(source.item);
            if (row == no_row || !seen_as(read, row, source.uid, source.location) || read.item_hold(row) != 0) {
                read_only_ = true;
                return false;
            }
            const auto hold = issuer_.issue();
            world_.hold_item(row, hold);
            installed_ = Lease{id, 0, source, hold};
            return true;
        });
    }

    Settlement<std::monostate> Session::cancel_interaction(std::uint64_t id) {
        return transact<std::monostate>([&]() -> std::expected<std::monostate, Failure> {
            retiring_ = id;
            if (lease_ && lease_->id == id && lease_->hold != 0)
                if (const auto row = world_.read().item_row(lease_->source.item);
                    row != no_row && world_.read().item_hold(row) == lease_->hold)
                    world_.hold_item(row, 0);
            return {};
        });
    }

    Settlement<DropResult> Session::execute_interaction(std::uint64_t id, const Location &target,
                                                        const std::optional<ItemReference> &occupant) {
        return play<DropResult>([&](ApplyContext &context) -> std::expected<DropResult, Failure> {
            retiring_ = id;
            if (!lease_ || lease_->id != id || lease_->invalidated != Lease::Invalidated::none || lease_->hold == 0)
                return std::unexpected{Failure{BareFailure{interaction_retired}}};
            return next::drop(context, {lease_->hold, lease_->source, target, occupant});
        });
    }

    Settlement<DropResult> Session::drop(const DropRequest &request) {
        return play<DropResult>([&](ApplyContext &context) { return next::drop(context, request); });
    }

    void Session::target_interaction(std::uint64_t id, std::uint64_t revision, const std::optional<Location> &target,
                                     const std::optional<ItemReference> &occupant) {
        if (!lease_ || lease_->id != id || lease_->invalidated != Lease::Invalidated::none ||
            revision <= lease_->target_revision)
            return;
        lease_->target_revision = revision;
        lease_->target = target;
        lease_->occupant = occupant;
    }

    Settlement<std::uint64_t> Session::advance(std::uint64_t steps) {
        return transact<std::uint64_t>(
            [&]() -> std::expected<std::uint64_t, Failure> {
                if (steps > 6000)
                    return std::unexpected{BareFailure{invalid_message}};
                ApplyContext context{world_, journal_, issuer_, candidate_, receipts_};
                steps_ = steps;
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
