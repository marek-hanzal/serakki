#pragma once

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "kernel/random.hpp"
#include "movement/movement.hpp"
#include "outcome/executor.hpp"
#include "outcome/planner.hpp"
#include "production/material_allocator.hpp"
#include "production/production.hpp"
#include "projection/projection.hpp"
#include "protocol/skb2.hpp"
#include "session/presentation.hpp"
#include "simulation/simulation.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <variant>
#include <vector>
#include <cstddef>

namespace neon {
class Skb2Val;
class Skb2Writer;
struct AdmittedCheckpoint;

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
    Identity item = 0;
    Identity hold = 0;
};

struct RelocationResult {
    Identity item = 0;
    DefUid def_uid = 0;
    BoardLoc previous{};
    BoardLoc location{};
};

struct JobSnapshot {
    Identity id = 0;
    Identity owner = 0;
    DefUid recipe = 0;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

using CommandResult = std::variant<
    std::monostate,
    bool,
    CheatsResult,
    Slot, // live spawned item slot
    TerminalResult,
    JobSnapshot,
    HoldResult,
    RelocationResult,
    DropResult,
    ReceiveResult,
    skb2::ActivationResult,
    AdvanceResult>;

class Session {
  public:
    static std::unique_ptr<Session> create(Skb2Val input);

    void execute_command(Skb2Val request);
    void write_command_reply(Skb2Writer &w, std::optional<double> core_ms) const;
    void write_snapshot(Skb2Writer &w, bool include_hold = true) const;
    void handle_query(Skb2Val request, Skb2Writer &w);
    void handle_control(Skb2Val request, Skb2Writer &w);
    void write_world_inspection(Skb2Writer &w) const;

  private:
    Session(
        std::unique_ptr<Config> cfg,
        Random::Words rnd,
        Identity cursor,
        std::uint64_t seq,
        bool cheats,
        bool simple_mode
    );
    Session(
        std::unique_ptr<Config> cfg,
        const AdmittedCheckpoint &cp,
        bool cheats,
        bool simple_mode
    );

    CommandResult dispatch_command(skb2::CommandOp op, Skb2Val payload, Random &candidate_rng);
    CommandResult dispatch_ui_command(skb2::CommandOp op, Skb2Val payload, Random &candidate_rng);

    TerminalResult retire_item(Slot item_slot);
    JobSnapshot start_line(Slot owner_slot, DefIdx recipe_idx, bool require_visible = false);
    void cancel_job(Slot job_slot);
    void cleanup_interaction(std::uint64_t id);
    void project_receipts(Identity original_current);

    void write_session_view(Skb2Writer &w) const;
    void write_context(Skb2Writer &w) const;
    void begin_read_reply(Skb2Writer &w) const;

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

    Random rng_;
    std::uint64_t seq_ = 0;
    bool cheats_ = false;
    bool simple_mode_ = false;
    bool cand_cheats_ = false;
    bool cand_simple_mode_ = false;

    ReceiptArena receipts_;
    std::vector<std::uint32_t> published_;
    std::vector<std::uint64_t> settled_jobs_bits_;
    std::vector<std::size_t> settled_jobs_dirty_;
    Identity cmd_base_cursor_ = 0;
    CommandResult result_{};
    std::optional<Failure> failure_;
    std::optional<std::uint64_t> retire_ui_;
    std::optional<ActiveInteractionView> start_ui_;
};

} // namespace neon
