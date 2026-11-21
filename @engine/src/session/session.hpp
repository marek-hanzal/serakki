#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "condition/condition.hpp"
#include "config/config.hpp"
#include "error/failure.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "outcome/executor.hpp"
#include "outcome/planner.hpp"
#include "production/material_allocator.hpp"
#include "production/production.hpp"
#include "projection/projection.hpp"
#include "protocol/skb3.hpp"
#include "session/presentation.hpp"
#include "simulation/simulation.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <string_view>
#include <variant>
#include <vector>

namespace serakki::checkpoint {
struct Checkpoint;
}

namespace neon {
class Skb3Reader;
class Skb3Writer;

struct AdvanceResult {
    std::uint64_t steps = 0;
    std::uint64_t simulated_ms = 0;
};

struct CheatsResult {
    bool ever_enabled = false;
    bool speed_up = false;
};

struct TerminalResult {
    std::uint32_t capture = 0;
};

struct HoldResult {
    serakki::identity::Identity item = 0;
    serakki::identity::Identity hold = 0;
};

struct RelocationResult {
    serakki::identity::Identity item = 0;
    serakki::uid::Uid def_uid = 0;
    serakki::board::location::Location previous{};
    serakki::board::location::Location location{};
};

struct JobSnapshot {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner = 0;
    serakki::uid::Uid recipe = 0;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

using CommandResult = std::variant<
    std::monostate,
    bool,
    CheatsResult,
    serakki::slot::Slot, // live spawned item slot
    TerminalResult,
    JobSnapshot,
    std::optional<HoldResult>,
    RelocationResult,
    DropResult,
    ReceiveResult,
    skb3::ActivationResult,
    AdvanceResult>;

class Session {
  public:
    static std::unique_ptr<Session> create(std::string_view bytes);
    [[nodiscard]] static bool command_wants_measure(std::string_view bytes) noexcept;

    void execute_command(std::string_view bytes);
    void write_command_reply(Skb3Writer &w, std::optional<double> core_ms) const;
    void handle_query(std::string_view bytes, Skb3Writer &w);
    void handle_control(std::string_view bytes, Skb3Writer &w);
    void write_world_inspection(Skb3Writer &w) const;

  private:
    // Wire-framing/primitive violation inside command decoding escapes into out-of-band InvalidMessage.
    struct WireInvalidMessage {};

    Session(
        std::unique_ptr<Config> cfg,
        serakki::random::RandomService::Words rnd,
        serakki::identity::Identity cursor,
        std::uint64_t seq,
        bool cheats,
        bool simple_mode
    );
    Session(
        std::unique_ptr<Config> cfg,
        const serakki::checkpoint::Checkpoint &checkpoint,
        bool cheats,
        bool simple_mode
    );

    static void require_wire_complete(const Skb3Reader &r);

    CommandResult dispatch_command(
        skb3::CommandOp op, Skb3Reader &r, serakki::random::RandomService &candidate_rng
    );
    CommandResult dispatch_ui_command(
        skb3::CommandOp op, Skb3Reader &r, serakki::random::RandomService &candidate_rng
    );

    TerminalResult retire_item(serakki::slot::Slot item_slot);
    JobSnapshot start_line(serakki::slot::Slot owner_slot, DefIdx recipe_idx, bool require_visible = false);
    void cancel_job(serakki::slot::Slot job_slot);
    void cleanup_interaction(std::uint64_t id);
    void project_receipts(serakki::identity::Identity original_current);

    void write_checkpoint_body(Skb3Writer &w) const;
    void write_context(Skb3Writer &w) const;
    void begin_read_reply(Skb3Writer &w, skb3::QueryOp op) const;

    std::unique_ptr<Config> cfg_;
    World world_;
    ConditionEvaluator cond_;
    MaterialAllocator alloc_;
    OutcomePlanner planner_;
    ProductionService prod_;
    PlacementPlanner place_;
    MovementService move_;
    OutcomeExecutor exec_;
    Simulation sim_;
    ProjectionService proj_;
    Presentation pres_;

    serakki::random::RandomService rng_;
    std::uint64_t seq_ = 0;
    bool cheats_ = false;
    bool simple_mode_ = false;
    bool cand_cheats_ = false;
    bool cand_simple_mode_ = false;

    ReceiptArena receipts_;
    std::vector<std::uint32_t> published_;
    std::vector<std::uint64_t> settled_jobs_bits_;
    std::vector<std::size_t> settled_jobs_dirty_;
    serakki::identity::Identity cmd_base_cursor_ = 0;
    std::uint64_t last_op_ = 0;
    CommandResult result_{};
    std::optional<Failure> failure_;
    std::optional<std::uint64_t> retire_ui_;
    std::optional<ActiveInteractionView> start_ui_;
};

} // namespace neon
