#include "config/service/config.hpp"
#include "support/check.hpp"
#include "support/world_config.hpp"

using namespace serakki::next;
using serakki::next::test::require;
using serakki::next::test::world_config;

namespace {
    // The refusal code of a compilation, or 0 when it compiles.
    std::uint32_t refusal(config::CoreConfig source) {
        const auto compiled = Config::compile(std::move(source));
        return compiled ? 0 : compiled.error().code;
    }

    config::Item &item(config::CoreConfig &source) {
        return source.items.entries.front().second;
    }

    // Within a collection every plan lowers before any UID is owned, so a weight
    // fault outranks an earlier duplicate UID.
    void plans_before_ownership() {
        auto source = world_config({});
        auto &intervals = *item(source).interval;
        std::get<config::IntervalSequence>(intervals.front()).uid = 16;
        intervals.push_back(config::IntervalRollSet{
            {config::SequenceChoice<config::Outcome>{{}, std::nullopt, 0}}, 51, 700, std::nullopt
        });
        require(refusal(std::move(source)) == 0x00010001, "A weight fault must outrank an interval UID clash");
    }

    // Material selectors and Condition rules name definitions by nonzero UIDs.
    void zero_references_refuse() {
        auto line = world_config({});
        config::ProductionLine production;
        production.uid = 40;
        production.input.push_back({{config::ItemSelector{0}, config::Distance::any}, 1});
        item(line).production = config::Production{{production}};
        require(refusal(std::move(line)) == 0x00020001, "A material selector without an Item UID must refuse");

        auto rule = world_config({});
        item(rule).conditions.push_back({30, config::ConditionNode{config::HasCounterRule{0, false, false}}});
        require(refusal(std::move(rule)) == 0x00020001, "A Condition rule without a Counter UID must refuse");
    }

    // An interaction header without a UID is deferred and owns nothing.
    void interaction_header_defers() {
        auto source = world_config({});
        item(source).interactions = std::vector<config::Interaction>{
            {0, std::nullopt, std::nullopt, config::InteractionSide::apply, config::AnySelector{}},
            {60, std::nullopt, std::nullopt, config::InteractionSide::apply, config::ItemSelector{0}},
            {60, std::nullopt, std::nullopt, config::InteractionSide::apply, config::AnySelector{}},
        };
        require(refusal(std::move(source)) == 0, "Faulty interaction headers must not refuse or own their UID");
    }
} // namespace

void run_config_tests() {
    plans_before_ownership();
    zero_references_refuse();
    interaction_header_defers();
}
