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
#include "wire/schema/skb2.hpp"
#include "wire/service/binary_reply.hpp"
#include "world/service/world.hpp"
#include <memory>
#include <optional>
#include <string_view>
#include <vector>

namespace serakki {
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
        void append_world_inspection(BinaryReplyWriter &output) const;

        // Native tests observe the latest command settlement without decoding its
        // compact reply; hosts never expose it.
        struct LastCommand {
            std::uint64_t sequence = 0;
            Identity cursor = 0;
            std::size_t events = 0;
            const Failure *failure = nullptr;
        };

        [[nodiscard]] LastCommand last_command() const noexcept {
            return {sequence_, issuer_.cursor(), published_.size(), failure_ ? &*failure_ : nullptr};
        }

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
        dispatch(skb2::Command operation, WireValue payload, Random &candidate);
        [[nodiscard]] CommandResult
        ui_dispatch(skb2::Command operation, WireValue payload, Random &candidate);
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
    };
} // namespace serakki
