#include "outcome/schema/outcome_program.hpp"

#include "engine_symbol/service/read_symbol.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "runtime_id/service/read_runtime_id.hpp"

#include <algorithm>
#include <cmath>
#include <exception>
#include <limits>
#include <stdexcept>
#include <string_view>

namespace serakki {
namespace {

using Json = nlohmann::ordered_json;
struct InvalidOperand final : std::exception {
    explicit InvalidOperand(const char *message) noexcept : message_(message) {}
    [[nodiscard]] const char *what() const noexcept override { return message_; }
    const char *message_;
};

template <typename T, typename Read> std::expected<T, ProgramDiagnostic> decode(Read read) {
    try {
        return read();
    } catch (const InvalidOperand &error) {
        return std::unexpected{ProgramDiagnostic{"Invalid functional Outcome value."}};
    } catch (const Json::exception &error) {
        return std::unexpected{ProgramDiagnostic{"Invalid functional Outcome value."}};
    }
}

std::string_view text(const Json &value) { return value.get_ref<const std::string &>(); }
Symbol uid(const Json &value) { return read_author_uid(value); }
Symbol optional_uid(const Json &source, const char *key) {
    const auto value = source.find(key);
    return value == source.end() ? Symbol{} : uid(*value);
}
std::uint32_t index_of(std::size_t size) {
    if (size > std::numeric_limits<std::uint32_t>::max())
        throw InvalidOperand{"Outcome program capacity exhausted"};
    return static_cast<std::uint32_t>(size);
}
std::uint64_t integer(const Json &value) { return read_runtime_id(value, true); }
double number(const Json &value) {
    if (!value.is_number())
        throw InvalidOperand{"Expected a numeric operand"};
    return value.get<double>();
}
CounterNumber counter(const Json &value) {
    const auto result = CounterNumber::from_number(number(value));
    if (!result)
        throw InvalidOperand{"Counter delta is outside the canonical range"};
    return *result;
}
GameTime time(const Json &value) {
    const auto result = GameTime::from_minutes(number(value));
    if (!result)
        throw InvalidOperand{"Outcome time is outside the canonical clock"};
    return *result;
}
Selector selector(const Json &value) {
    const auto type = text(value.at("type"));
    if (type == "any")
        return {};
    if (type == "item")
        return {SelectorKind::item, uid(value.at("itemUid"))};
    if (type == "group")
        return {SelectorKind::group, uid(value.at("groupUid"))};
    throw InvalidOperand{"Selector type is invalid"};
}
QueryDistance distance(const Json &value) {
    const auto name = text(value);
    if (name == "any")
        return QueryDistance::any;
    if (name == "self")
        return QueryDistance::self;
    if (name == "close")
        return QueryDistance::close;
    if (name == "near-close")
        return QueryDistance::near_close;
    if (name == "near")
        return QueryDistance::near;
    if (name == "far")
        return QueryDistance::far;
    throw InvalidOperand{"Outcome query requires a Board distance"};
}
Placement placement(const Json &source) {
    const auto value = source.find("placement");
    // Rust's admitted-source reader treats absent/nontext placement as its default.
    if (value == source.end() || !value->is_string() || *value == "drop")
        return Placement::drop;
    if (*value == "random")
        return Placement::random;
    throw InvalidOperand{"Placement is invalid"};
}
std::optional<DropDestination> destination(const Json &source) {
    const auto value = source.find("destination");
    if (value == source.end())
        return std::nullopt;
    if (value->is_string() && *value == "previous")
        return DropPrevious{};
    const auto type = text(value->at("type"));
    if (type == "parent")
        return DropParent{};
    if (type == "space")
        return DropSpace{uid(value->at("spaceUid"))};
    if (type == "inventory") {
        const auto owner = text(value->at("owner"));
        if (owner != "self" && owner != "interaction-target")
            throw InvalidOperand{"Inventory owner is invalid"};
        return DropInventory{owner == "self" ? DropInventoryOwner::self
                                             : DropInventoryOwner::interaction_target,
                             decode<Symbol>([&] { return uid(value->at("spaceUid")); })};
    }
    throw InvalidOperand{"Drop destination is invalid"};
}
std::optional<DropTarget> target(const Json &source) {
    const auto value = source.find("target");
    if (value == source.end())
        return std::nullopt;
    return DropTarget{uid(value->at("spaceUid")),
                      {integer(value->at("x")), integer(value->at("y"))}};
}
QuantityBounds quantity(const Json &value) {
    const QuantityBounds bounds{integer(value.at("min")), integer(value.at("max"))};
    if (bounds.min == 0 || bounds.min > bounds.max || bounds.max > 9007199254740991ULL)
        throw InvalidOperand{"Drop quantity is invalid"};
    return bounds;
}
DropSubject subject(const Json &source) {
    const auto name = text(source.at("subject"));
    if (name == "self")
        return DropSelf{};
    if (name != "item")
        throw InvalidOperand{"Drop Self namespace is invalid"};
    return DropItem{decode<std::optional<DropTarget>>([&] { return target(source); }),
                    decode<Symbol>([&] { return uid(source.at("itemUid")); }),
                    decode<QuantityBounds>([&] { return quantity(source.at("quantity")); })};
}
OrderTarget order_target(const Json &value) {
    const auto type = text(value.at("type"));
    if (type == "self")
        return OrderSelf{};
    if (type == "query")
        return OrderQuery{uid(value.at("itemUid")), distance(value.at("distance"))};
    throw InvalidOperand{"Order target is invalid"};
}
SpaceDestination space_destination(const Json &value) {
    if (value.is_string() && value == "previous")
        return PreviousSpace{};
    const auto space_uid = uid(value.at("spaceUid"));
    const auto type = text(value.at("type"));
    if (type == "space")
        return GlobalSpace{space_uid};
    if (type == "inventory")
        return InventorySpace{space_uid};
    throw InvalidOperand{"Space destination is invalid"};
}
OutcomeForm form(const Json &source, bool weighted) {
    const auto type = text(source.at("type"));
    if (type == "sequence")
        return OutcomeForm::sequence;
    if (type == "roll")
        return OutcomeForm::roll;
    if (!weighted && type == "roll-set")
        return OutcomeForm::roll_set;
    throw InvalidOperand{"Outcome plan form is invalid"};
}
OutcomeLeaf leaf(const Json &source) {
    OutcomeLeaf result;
    result.available = decode<Symbol>([&] { return optional_uid(source, "available"); });
    const auto kind = decode<std::string_view>([&] { return text(source.at("type")); });
    if (!kind) {
        result.value = InvalidOutcome{kind.error()};
        return result;
    }
    const auto identifier = [&](const char *key) {
        return decode<Symbol>([&] { return uid(source.at(key)); });
    };
    if (*kind == "counter")
        result.value =
            CounterOutcome{identifier("counterUid"),
                           decode<CounterNumber>([&] { return counter(source.at("delta")); })};
    else if (*kind == "counter-transfer")
        result.value = CounterTransferOutcome{identifier("counterUid")};
    else if (*kind == "time")
        result.value = TimeOutcome{decode<GameTime>([&] { return time(source.at("time")); })};
    else if (*kind == "atmosphere")
        result.value =
            AtmosphereOutcome{identifier("atmosphereUid"),
                              decode<double>([&] { return number(source.at("duration")); })};
    else if (*kind == "playlist")
        result.value = PlaylistOutcome{identifier("playlistUid")};
    else if (*kind == "remove")
        result.value = RemoveOutcome{};
    else if (*kind == "replace")
        result.value = ReplaceOutcome{identifier("itemUid")};
    else if (*kind == "move")
        result.value = MoveOutcome{decode<std::optional<Selector>>([&] {
            const auto value = source.find("target");
            return value == source.end() ? std::optional<Selector>{}
                                         : std::optional{selector(*value)};
        })};
    else if (*kind == "order")
        result.value =
            OrderOutcome{identifier("productionUid"),
                         decode<OrderTarget>([&] { return order_target(source.at("target")); })};
    else if (*kind == "item")
        result.value =
            ItemOutcome{decode<Placement>([&] { return placement(source); }),
                        decode<std::optional<DropDestination>>([&] { return destination(source); }),
                        decode<DropSubject>([&] { return subject(source); })};
    else if (*kind == "space")
        result.value = SpaceOutcome{
            decode<SpaceDestination>([&] { return space_destination(source.at("space")); })};
    else if (*kind == "space-reset")
        result.value = SpaceResetOutcome{
            decode<Symbol>([&] { return optional_uid(source, "targetSpaceUid"); }),
            identifier("spaceUid")};
    else
        result.value = InvalidOutcome{{"Unknown Outcome type"}};
    return result;
}
OutcomeRange compile_leaves(const Json &source, OutcomeProgram &program) {
    if (!source.is_array())
        throw InvalidOperand{"Ordered leaves are missing"};
    const OutcomeRange range{index_of(program.outcomes.size()), index_of(source.size())};
    for (const auto &value : source)
        program.outcomes.push_back(leaf(value));
    return range;
}
OutcomeRange compile_rolls(const Json &source, OutcomeProgram &program) {
    if (!source.is_array())
        throw InvalidOperand{"Rolls are missing"};
    const OutcomeRange range{index_of(program.rolls.size()), index_of(source.size())};
    for (const auto &value : source) {
        OutcomeRoll roll;
        roll.chance = decode<double>([&] {
            const auto chance = number(value.at("chance"));
            if (!std::isfinite(chance) || chance < 0 || chance > 1)
                throw InvalidOperand{"Chance is invalid"};
            return chance;
        });
        roll.outcomes =
            decode<OutcomeRange>([&] { return compile_leaves(value.at("outcome"), program); });
        program.rolls.push_back(roll);
    }
    return range;
}
OutcomeBlock block(const Json &source, OutcomeProgram &program, bool weighted) {
    OutcomeBlock result;
    result.form = decode<OutcomeForm>([&] { return form(source, true); });
    result.available =
        decode<Symbol>([&] { return weighted ? optional_uid(source, "available") : Symbol{}; });
    result.weight = decode<double>([&] {
        if (!weighted)
            return 1.0;
        const auto weight = number(source.at("weight"));
        if (!std::isfinite(weight) || weight < 1 || std::trunc(weight) != weight)
            throw InvalidOperand{"Set weight is invalid"};
        return weight;
    });
    if (!result.form) {
        result.entries = std::unexpected{result.form.error()};
    } else {
        result.entries = decode<OutcomeRange>([&] {
            return *result.form == OutcomeForm::sequence
                       ? compile_leaves(source.at("outcome"), program)
                       : compile_rolls(source.at("roll"), program);
        });
    }
    return result;
}

template <typename T>
std::span<const T> read_range(const std::pmr::vector<T> &values, OutcomeRange range) {
    const auto begin = static_cast<std::size_t>(range.begin);
    const auto count = static_cast<std::size_t>(range.count);
    if (begin > values.size() || count > values.size() - begin)
        throw std::logic_error("Prepared Outcome range exceeds its owning program");
    return std::span<const T>{values}.subspan(begin, count);
}

} // namespace

OutcomeProgram compile_outcome(const Json &source, std::pmr::memory_resource *memory) {
    if (!memory)
        throw std::invalid_argument("Outcome compilation requires a memory resource");
    OutcomeProgram program{memory};
    program.form = decode<OutcomeForm>([&] { return form(source, false); });
    program.available = decode<Symbol>([&] { return optional_uid(source, "available"); });
    if (!program.form) {
        program.alternatives = std::unexpected{program.form.error()};
        return program;
    }
    program.alternatives = decode<OutcomeRange>([&] {
        if (*program.form == OutcomeForm::roll_set) {
            const auto &sets = source.at("sets");
            if (!sets.is_array())
                throw InvalidOperand{"Weighted sets are missing"};
            program.blocks.reserve(sets.size());
            for (const auto &set : sets)
                program.blocks.push_back(block(set, program, true));
        } else {
            program.blocks.push_back(block(source, program, false));
        }
        return OutcomeRange{0, index_of(program.blocks.size())};
    });
    if (*program.form == OutcomeForm::roll_set) {
        double maximum = 0;
        for (const auto &entry : program.blocks) {
            if (!entry.weight)
                throw EngineError(ErrorCode::invalid_message,
                                  "Weighted alternatives require valid positive weights.");
            maximum += *entry.weight;
            if (!std::isfinite(maximum))
                throw EngineError(ErrorCode::invalid_message,
                                  "Maximum weighted sum must be finite.");
        }
    }
    program.prime_board_facts =
        std::ranges::any_of(program.blocks,
                            [](const OutcomeBlock &entry) {
                                return entry.available && entry.available->present();
                            }) ||
        std::ranges::any_of(program.outcomes, [](const OutcomeLeaf &entry) {
            return (entry.available && entry.available->present()) ||
                   std::holds_alternative<MoveOutcome>(entry.value) ||
                   std::holds_alternative<OrderOutcome>(entry.value);
        });
    if (*program.form == OutcomeForm::sequence && program.alternatives &&
        program.alternatives->begin == 0 && program.alternatives->count == 1 &&
        program.blocks.size() == 1 && !program.outcomes.empty()) {
        const auto &block = program.blocks.front();
        program.counter_sequence =
            block.form && *block.form == OutcomeForm::sequence && block.entries &&
            block.entries->begin == 0 && block.entries->count == program.outcomes.size() &&
            std::ranges::all_of(program.outcomes, [](const OutcomeLeaf &leaf) {
                return leaf.available && !leaf.available->present() &&
                       std::holds_alternative<CounterOutcome>(leaf.value);
            });
    }
    return program;
}

std::span<const OutcomeBlock> OutcomeProgram::block_range(OutcomeRange range) const {
    return read_range(blocks, range);
}
std::span<const OutcomeRoll> OutcomeProgram::roll_range(OutcomeRange range) const {
    return read_range(rolls, range);
}
std::span<const OutcomeLeaf> OutcomeProgram::outcome_range(OutcomeRange range) const {
    return read_range(outcomes, range);
}

} // namespace serakki
