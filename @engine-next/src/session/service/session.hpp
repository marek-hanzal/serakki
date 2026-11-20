#pragma once

#include "apply/fn/drop.hpp"
#include "apply/fn/reference.hpp"
#include "apply/schema/activation.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "tool/schema/relocation.hpp"
#include "config/service/config.hpp"
#include "failure/schema/failure.hpp"
#include "identity/service/identity_issuer.hpp"
#include "journal/service/journal.hpp"
#include "random/service/random.hpp"
#include "receipt/service/receipt_log.hpp"
#include "presentation/schema/lease.hpp"
#include "presentation/service/presentation.hpp"
#include "world/service/world.hpp"

#include <cstdint>
#include <expected>
#include <memory>
#include <variant>
#include <vector>

namespace serakki::inline next {
    struct SessionPreferences {
        bool simple_mode = false, cheats = false;
    };

    // One settled command: its committed facts and result, or its refusal with no facts.
    template <class Result> struct Settlement {
        std::vector<Event> events;
        std::expected<Result, Failure> outcome;
    };

    // One world session: the compiled configuration, the canonical World with its
    // journal, the world random stream, the commit sequence and the identity
    // issuer. Every command runs as one transaction: it commits whole or leaves
    // the World as it was. Preferences belong to the session and never reach a save.
    class Session {
      public:
        // A new world, unconstructed until `start_game`.
        Session(std::unique_ptr<const Config> config, Random::Words random, SessionPreferences preferences);
        // A world restored from an admitted checkpoint.
        Session(std::unique_ptr<const Config> config, const Checkpoint &checkpoint, SessionPreferences preferences);
        Session(const Session &) = delete;
        Session &operator=(const Session &) = delete;

        [[nodiscard]] Settlement<std::monostate> set_preferences(SessionPreferences preferences);
        [[nodiscard]] Settlement<bool> acknowledge_entry();
        [[nodiscard]] Settlement<CheatState> set_speed_up(bool enabled);
        [[nodiscard]] Settlement<std::monostate> set_world_time(double minutes);
        [[nodiscard]] Settlement<std::monostate> start_game();
        [[nodiscard]] Settlement<std::uint64_t> advance(std::uint64_t steps);
        [[nodiscard]] Settlement<JobState> tool_start(Identity owner, Uid line);
        [[nodiscard]] Settlement<bool> tool_cancel(Identity owner, Identity job);
        [[nodiscard]] Settlement<JobState> player_start(Identity owner, Uid owner_uid, const Location &location, Uid line);
        [[nodiscard]] Settlement<bool> player_cancel(Identity owner, Uid owner_uid, const Location &location,
                                                     Identity job);
        [[nodiscard]] Settlement<ActivationResult> activate_item(const ItemReference &item);
        [[nodiscard]] Settlement<StateItem> spawn_item(Uid item, const std::optional<Location> &origin);
        [[nodiscard]] Settlement<StateItem> remove_item(const ItemReference &item);
        [[nodiscard]] Settlement<std::monostate> show_space(Identity space);
        [[nodiscard]] Settlement<Relocation> relocate_item(Identity item, const Location &location);
        [[nodiscard]] Settlement<std::monostate> reset_space(Identity space, Uid definition);

        // The interaction lease: a start lifts an unheld Item under a fresh hold;
        // a cancel or an execution retires its interaction, and every smaller one.
        [[nodiscard]] Settlement<bool> start_interaction(std::uint64_t id, const ItemReference &source);
        [[nodiscard]] Settlement<std::monostate> cancel_interaction(std::uint64_t id);
        [[nodiscard]] Settlement<DropResult> execute_interaction(std::uint64_t id, const Location &target,
                                                                 const std::optional<ItemReference> &occupant);
        // A drop without the lease: as seen, or exactly with an optional carried hold.
        [[nodiscard]] Settlement<DropResult> drop(const DropRequest &request);
        // Points the lease at a newer target; changes nothing in the World.
        void target_interaction(std::uint64_t id, std::uint64_t revision, const std::optional<Location> &target,
                                const std::optional<ItemReference> &occupant);

        [[nodiscard]] Checkpoint checkpoint(bool exact) const;

        // The view controls: none changes the World, the stream or the sequence.
        [[nodiscard]] std::optional<Failure> set_view(std::uint64_t revision, std::optional<std::uint64_t> observation,
                                                      std::optional<std::uint64_t> watch, Identity target) {
            return presentation_.set_view(revision, observation, watch, target, sequence_);
        }
        [[nodiscard]] bool consume_publication(std::uint64_t through, std::uint64_t revision,
                                               std::uint64_t reset_revision, std::optional<std::uint64_t> navigation) {
            return presentation_.consume(through, revision, reset_revision, navigation);
        }
        [[nodiscard]] std::optional<Failure> reset_publication() {
            return presentation_.reset();
        }
        [[nodiscard]] std::expected<Publication, Failure> publish(const PreviousBoard *previous) const {
            return presentation_.publish(world_.read(), previous, lease_ ? &*lease_ : nullptr,
                                         preferences_.simple_mode, sequence_);
        }
        [[nodiscard]] const Presentation &presentation() const noexcept {
            return presentation_;
        }

        [[nodiscard]] const Config &config() const noexcept {
            return *config_;
        }
        [[nodiscard]] const World &world() const noexcept {
            return world_;
        }
        [[nodiscard]] const SessionPreferences &preferences() const noexcept {
            return preferences_;
        }
        [[nodiscard]] std::uint64_t sequence() const noexcept {
            return sequence_;
        }
        [[nodiscard]] Identity identity_cursor() const noexcept {
            return issuer_.cursor();
        }

      private:
        Session(std::unique_ptr<const Config> config, Random::Words random, std::uint64_t sequence, Identity cursor,
                SessionPreferences preferences);

        // Runs one command transaction around `operation`, which writes the World,
        // appends receipts and may stage preferences. Without `history` the
        // operation settles the previous Space itself.
        template <class Result, class Operation> Settlement<Result> transact(Operation operation, bool history = true);
        // A command that runs gameplay with the World and this command's streams.
        template <class Result, class Command> Settlement<Result> play(Command command);

        std::unique_ptr<const Config> config_;
        Journal journal_;
        World world_;
        IdentityIssuer issuer_;
        // A command draws from its own fork of the stream and commits it whole.
        Random random_, candidate_;
        SessionPreferences preferences_, staged_;
        std::uint64_t sequence_ = 0;
        ReceiptLog receipts_;
        // The running command only read the World: it settles no history, no
        // admission and no receipts.
        bool read_only_ = false;
        // The lease, the greatest retired interaction, the interaction the running
        // command retires afterwards, a lease it installs and an invalidation it found.
        std::optional<Lease> lease_, installed_;
        std::optional<std::uint64_t> retired_, retiring_;
        std::optional<Lease::Invalidated> invalidation_;
        Presentation presentation_;
        // The simulation steps the running command advanced, which the presentation counts.
        std::uint64_t steps_ = 0;

        // Releases the lease's hold in the running command when the World no longer shows its source.
        void invalidate_lease();
        // After a command: a retired interaction releases its hold in a commit of its own and leaves.
        void retire_interaction();
        State image_;
    };
} // namespace serakki::inline next
