#include "config/schema/core_config.hpp"
#include "protocol/fn/typescript_protocol.hpp"
#include "support/check.hpp"

using namespace serakki::next;
using serakki::next::test::require;

namespace {
    // A configuration touching every variant family of the layout.
    config::CoreConfig sample() {
        using namespace config;
        CoreConfig value;
        value.counters = {{5}};
        value.groups = {{10}};
        value.start = {720, 4, {4}};
        Item item;
        item.uid = 16;
        item.ui = ItemUi::production;
        item.artwork = {1, std::vector<ArtworkAlternative>{{30, 2}}};
        item.groups = std::vector<Uid>{10};
        item.counters = std::vector<InitialCounter>{{0.0, 100.0, 5, 2.5}};
        ConditionGroup group{30, Logic::or_, true, {}};
        group.children.emplace_back(CounterRule{1.0, std::nullopt, 5, true, false, true, false});
        group.children.emplace_back(PatternRule{{{-1, 0, EmptyCell{}}, {1, 1, GroupSelector{10}}}, false, true});
        group.children.emplace_back(ConditionGroup{31, Logic::and_, std::nullopt, {ConditionNode{TimeRule{60, 30, false, false}}}});
        item.conditions.push_back({30, ConditionNode{std::move(group)}});
        ProductionLine line;
        line.uid = 40;
        line.input.push_back({{GroupSelector{10}, Distance::near_close}, 2});
        line.outcome = RollSetPlan<Outcome>{{SequenceChoice<Outcome>{{MoveOutcome{std::nullopt, AnySelector{}}}, 30, 3}}};
        line.runtime_ms = 1500;
        line.ui = LineUi::simple;
        item.production = Production{{line}};
        item.interval = std::vector<Interval>{IntervalSequence{
            {ItemSpawnOutcome{std::nullopt, Placement::random, DropDestination{PreviousDestination{}}, 16, {1, 2}},
             ItemPositionOutcome{std::nullopt, Placement::drop, 16, {1, 1}, {4, 3, 2}},
             ItemSelfOutcome{std::nullopt, Placement::drop, DropDestination{InventoryDestination{8, InventoryOwner::interaction_target}}}},
            50,
            700,
            std::nullopt
        }};
        item.interactions = std::vector<Interaction>{
            {60, BranchSequence{{CounterOutcome{std::nullopt, 5, -1.5}}, std::nullopt}, std::nullopt, InteractionSide::receive, ItemSelector{16}}
        };
        value.items.entries.emplace_back(16, std::move(item));
        value.spaces.push_back({4, 17, 13, {{0, 0}}, {{1, 1, 16}}, 2});
        value.atmospheres.push_back({2, {{{3, 360}}}});
        value.music = Music{3, {{{3, Playlist{}}}}};
        return value;
    }

    // The configuration layout round-trips through SKB3 and generates its TypeScript mirror.
    void round_trip() {
        const auto value = sample();
        Writer output;
        encode(output, value);
        Reader input(output.bytes());
        config::CoreConfig decoded;
        decode(input, decoded);
        require(input.complete(), "The configuration layout refused its own encoding");
        Writer again;
        encode(again, decoded);
        require(
            std::equal(output.bytes().begin(), output.bytes().end(), again.bytes().begin(), again.bytes().end()),
            "The configuration layout lost data in a round trip"
        );
        TypeScriptCodec codec;
        const auto root = codec.encode_function<config::CoreConfig>();
        require(root == "CoreConfig" && codec.encoders().find("encode_ConditionNode") != std::string::npos,
                "The TypeScript mirror misses configuration types");
    }
} // namespace

// The whole protocol generates one TypeScript codec with stable entry points and a layout hash.
static void protocol_codec() {
    const auto first = typescript_protocol(), second = typescript_protocol();
    require(
        first.encoder.find("export const encodeEngineProtocolFn") != std::string::npos &&
            first.decoder.find("export const decodeEngineProtocolFn") != std::string::npos &&
            first.hash.size() == 64 && first.hash == second.hash && first.decoder == second.decoder,
        "The generated TypeScript protocol is incomplete or not deterministic"
    );
}

void run_core_config_tests() {
    round_trip();
    protocol_codec();
}
