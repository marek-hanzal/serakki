#pragma once

#include "catalog/service/catalog.hpp"
#include "game_error/error/failure.hpp"
#include "game_random/service/random.hpp"
#include "movement/service/movement.hpp"
#include "outcome/service/outcome_executor.hpp"
#include "outcome/service/outcome_planner.hpp"
#include "production/service/production.hpp"
#include "receipt/service/receipt_arena.hpp"
#include "session/schema/command_result.hpp"
#include "session/service/presentation.hpp"
#include "simulation/service/simulation.hpp"
#include "wire/service/world_encoding.hpp"
#include "world/service/world.hpp"
#include <memory>
#include <optional>
#include <string_view>
#include <vector>

namespace serakki {
    class BinaryReplyWriter;
    class WireValue;
    struct AdmittedCheckpoint;

    class Engine {
      public:
        [[nodiscard]] static std::unique_ptr<Engine> create(WireValue input);
        void execute(WireValue request);
        void
        append_binary_response(BinaryReplyWriter &output, std::optional<double> core_ms = {}) const;
        void append_snapshot(BinaryReplyWriter &output, CheckpointMode mode = CheckpointMode::exact) const;
        void append_query(WireValue request, BinaryReplyWriter &output);
        void append_control(WireValue request, BinaryReplyWriter &output);
        void append_diagnostics(BinaryReplyWriter &output) const;
        void append_world_inspection(BinaryReplyWriter &output) const;

      private:
        Engine(
            std::unique_ptr<Catalog> catalog,
            Random::Words random,
            Identity cursor,
            std::uint64_t sequence,
            bool cheats
        );
        Engine(std::unique_ptr<Catalog> catalog, AdmittedCheckpoint checkpoint, bool cheats);
        [[nodiscard]] CommandResult
        dispatch(std::string_view operation, WireValue payload, Random &candidate);
        [[nodiscard]] CommandResult
        ui_dispatch(std::string_view operation, WireValue payload, Random &candidate);
        [[nodiscard]] PaidJob start_line(
            const WorldRead &read,
            ItemHandle owner,
            CatalogSlot recipe,
            bool require_visible = false
        );
        void cancel_job(JobHandle job);
        void append_session_view(BinaryReplyWriter &output, const WorldRead &read) const;
        void append_context(BinaryReplyWriter &output, const WorldRead &read) const;
        void begin_read_reply(BinaryReplyWriter &output) const;
        [[nodiscard]] TerminalResult retire_item(ItemHandle item);
        void cleanup_interaction(std::uint64_t id);
        void project_receipts(Identity original_current);
        std::unique_ptr<Catalog> catalog_;
        IdentityIssuer issuer_;
        World world_;
        Conditions conditions_;
        OutcomePlanner planner_;
        Production production_;
        Movement movement_;
        OutcomeExecutor executor_;
        Simulation simulation_;
        GameView view_;
        Presentation presentation_;
        Random random_;
        ReceiptArena receipts_;
        mutable WorldEncoding encoding_;
        std::vector<std::uint32_t> published_;
        std::vector<std::uint64_t> settled_jobs_;
        std::vector<std::size_t> settled_job_words_;
        CommandResult result_;
        std::optional<Failure> failure_;
        std::uint64_t sequence_ = 0;
        Identity command_base_cursor_ = 0;
        bool cheats_ = false;
        bool candidate_cheats_ = false;
        bool simple_mode_ = false, candidate_simple_mode_ = false;
        std::optional<std::uint64_t> retire_ui_;
        std::optional<GameView::Interaction> start_ui_;

        struct CommandTrace {
            std::uint64_t sequence = 0, elapsed_ns = 0;
            Identity cursor = 0;
            bool failed = false;
        };

        std::uint8_t profile_level_ = 0;
        std::uint64_t profile_calls_ = 0, profile_elapsed_ns_ = 0, profile_maximum_ns_ = 0;
        std::vector<CommandTrace> profile_trace_;
    };
} // namespace serakki
