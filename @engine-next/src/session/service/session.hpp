#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/service/config.hpp"
#include "failure/schema/failure.hpp"
#include "identity/service/identity_issuer.hpp"
#include "journal/service/journal.hpp"
#include "random/service/random.hpp"
#include "receipt/service/receipt_log.hpp"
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

        [[nodiscard]] Checkpoint checkpoint(bool exact) const;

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
        // appends facts and may stage preferences.
        template <class Result, class Operation> Settlement<Result> transact(Operation operation);

        std::unique_ptr<const Config> config_;
        Journal journal_;
        World world_;
        IdentityIssuer issuer_;
        Random random_;
        SessionPreferences preferences_, staged_;
        std::uint64_t sequence_ = 0;
        // A constructed world passes world admission before its first commit.
        bool admission_pending_ = false;
        ReceiptLog receipts_;
        State image_;
    };
} // namespace serakki::inline next
