#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "failure/schema/failure.hpp"
#include "presentation/schema/lease.hpp"
#include "presentation/schema/publication.hpp"
#include "receipt/service/receipt_log.hpp"
#include "world/service/world_read.hpp"

#include <expected>
#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace serakki::inline next {
    // What the player currently observes and what a publication still owes them:
    // the Board epoch and its retirement, the Detail watch and its subject, the
    // last navigation and its notice, and up to 128 pending hint facts. It is
    // session-local and changes only when a command commits and through the
    // view controls; it is never saved and never undone with the World.
    class Presentation {
      public:
        // The Detail target: a watched Item id, or the terminal capture of the
        // Item that left with no successor in its cell.
        struct Subject {
            Identity item = 0;
            std::optional<StateItem> removed;
            std::uint64_t removed_at = 0;
        };
        // A Board notice of a rebuilt Space, or of a destroyed one it left.
        struct Notice {
            std::uint64_t sequence = 0;
            Uid destination = 0, destroyed = 0;
            bool home = false;
        };
        struct Subjected {
            Identity id = 0;
            Uid definition = 0;
            Location location;
        };
        struct ProductionStarted {
            Identity owner = 0;
            Uid production = 0;
        };
        struct MaterialConsumed {
            Identity source = 0, owner = 0;
            Uid definition = 0;
        };
        struct MoveContact {
            Subjected source, target;
        };
        struct PlacementOrigin {
            Subjected item;
            std::optional<HintOrigin> origin;
        };
        struct Audio {
            Sound event = Sound::job__started;
            double strength = 1;
        };
        struct Fact {
            std::uint64_t sequence = 0;
            Identity space = 0;
            std::variant<ProductionStarted, MaterialConsumed, MoveContact, PlacementOrigin, Audio> value;
        };
        // What one committed command changes.
        struct Delta {
            std::uint64_t steps = 0;
            std::optional<Subject> subject;
            std::optional<std::uint64_t> navigation;
            std::optional<Notice> notice;
            bool board_retired = false, reset = false;
            std::vector<Fact> facts;
        };

        // The current Space a command started in and its active definition (0 when none).
        struct Found {
            Identity current = 0;
            Uid definition = 0;
        };

        // A command's contribution from the World it started from, the World it
        // commits and its published facts, read before it commits; it fails when
        // a presentation counter would exhaust. `before` is read only for Items a
        // recorded fact locates where the command found them.
        [[nodiscard]] std::expected<Delta, Failure> prepare(const WorldRead &before, Found found, const WorldRead &after,
                                                            std::span<const Event> published,
                                                            std::span<const Receipt> receipts, std::uint64_t sequence,
                                                            std::uint64_t steps) const;
        void commit(Delta delta);

        // Control 128: a newer view revision changes what the player observes;
        // a new Board observation resets pending publication.
        [[nodiscard]] std::optional<Failure> set_view(std::uint64_t revision, std::optional<std::uint64_t> observation,
                                                      std::optional<std::uint64_t> watch, Identity target,
                                                      std::uint64_t sequence);
        // Control 131: the host lost its frame and needs a full publication.
        [[nodiscard]] std::optional<Failure> reset();
        // Control 130: drops published facts; whether a publication is still owed.
        [[nodiscard]] bool consume(std::uint64_t through, std::uint64_t revision, std::uint64_t reset_revision,
                                   std::optional<std::uint64_t> navigation);

        // Query 66. The previous Board only selects and completes hints.
        [[nodiscard]] std::expected<Publication, Failure> publish(const WorldRead &read, const PreviousBoard *previous,
                                                                  const Lease *lease, bool simple,
                                                                  std::uint64_t sequence) const;

        [[nodiscard]] std::uint64_t revision() const noexcept {
            return revision_;
        }
        [[nodiscard]] std::uint64_t epoch() const noexcept {
            return epoch_;
        }
        [[nodiscard]] std::uint64_t reset_revision() const noexcept {
            return reset_revision_;
        }
        [[nodiscard]] bool has_board_facts() const noexcept {
            return observation_ && !facts_.empty();
        }
        [[nodiscard]] std::optional<std::uint64_t> watch() const noexcept {
            return watch_;
        }
        // The watched Item while the subject is not terminal.
        [[nodiscard]] std::optional<Identity> watched_item() const noexcept {
            return watch_ && !subject_.removed ? std::optional{subject_.item} : std::nullopt;
        }

      private:
        std::uint64_t epoch_ = 0, revision_ = 0, reset_revision_ = 0, steps_ = 0, observed_after_ = 0;
        bool reset_ = true, navigation_baseline_ = true;
        std::optional<std::uint64_t> observation_, watch_, navigation_;
        Subject subject_;
        std::optional<Notice> notice_;
        std::vector<Fact> facts_;
    };
} // namespace serakki::inline next
