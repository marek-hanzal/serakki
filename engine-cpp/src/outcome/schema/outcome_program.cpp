#include "outcome/schema/outcome_program.hpp"

#include "engine_symbol/service/symbol_table.hpp"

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

template <typename T, typename Read>
std::expected<T, ProgramDiagnostic> decode(SymbolTable &symbols, Read read) {
    try {
        return read();
    } catch (const InvalidOperand &error) {
        return std::unexpected{ProgramDiagnostic{symbols.intern(error.what())}};
    } catch (const Json::exception &error) {
        return std::unexpected{ProgramDiagnostic{symbols.intern(error.what())}};
    }
}

std::string_view text(const Json &value) { return value.get_ref<const std::string &>(); }
Symbol uid(const Json &value, SymbolTable &symbols) { return symbols.intern(text(value)); }
Symbol optional_uid(const Json &source, const char *key, SymbolTable &symbols) {
    const auto value = source.find(key);
    return value == source.end() ? Symbol{} : uid(*value, symbols);
}
std::uint32_t index_of(std::size_t size) {
    if (size > std::numeric_limits<std::uint32_t>::max())
        throw InvalidOperand{"Outcome program capacity exhausted"};
    return static_cast<std::uint32_t>(size);
}
std::uint64_t integer(const Json &value) {
    if (value.is_number_unsigned())
        return value.get<std::uint64_t>();
    if (value.is_number_integer() && value.get<std::int64_t>() >= 0)
        return static_cast<std::uint64_t>(value.get<std::int64_t>());
    throw InvalidOperand{"Expected a nonnegative integer"};
}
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
Selector selector(const Json &value, SymbolTable &symbols) {
    const auto type = text(value.at("type"));
    if (type == "any")
        return {};
    if (type == "item")
        return {SelectorKind::item, uid(value.at("itemUid"), symbols)};
    if (type == "group")
        return {SelectorKind::group, uid(value.at("groupUid"), symbols)};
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
std::optional<DropDestination> destination(const Json &source, SymbolTable &symbols) {
    const auto value = source.find("destination");
    if (value == source.end())
        return std::nullopt;
    if (value->is_string() && *value == "previous")
        return DropPrevious{};
    const auto type = text(value->at("type"));
    if (type == "parent")
        return DropParent{};
    if (type == "space")
        return DropSpace{uid(value->at("spaceUid"), symbols)};
    if (type == "inventory") {
        const auto owner = text(value->at("owner"));
        if (owner != "self" && owner != "interaction-target")
            throw InvalidOperand{"Inventory owner is invalid"};
        return DropInventory{
            owner == "self" ? DropInventoryOwner::self : DropInventoryOwner::interaction_target,
            decode<Symbol>(symbols, [&] { return uid(value->at("spaceUid"), symbols); })};
    }
    throw InvalidOperand{"Drop destination is invalid"};
}
std::optional<DropTarget> target(const Json &source, SymbolTable &symbols) {
    const auto value = source.find("target");
    if (value == source.end())
        return std::nullopt;
    return DropTarget{uid(value->at("spaceUid"), symbols),
                      {integer(value->at("x")), integer(value->at("y"))}};
}
QuantityBounds quantity(const Json &value) {
    const QuantityBounds bounds{integer(value.at("min")), integer(value.at("max"))};
    if (bounds.min == 0 || bounds.min > bounds.max || bounds.max > 9007199254740991ULL)
        throw InvalidOperand{"Drop quantity is invalid"};
    return bounds;
}
DropSubject subject(const Json &source, SymbolTable &symbols) {
    const auto name = text(source.at("subject"));
    if (name == "self")
        return DropSelf{};
    if (name != "item")
        throw InvalidOperand{"Drop Self namespace is invalid"};
    return DropItem{
        decode<std::optional<DropTarget>>(symbols, [&] { return target(source, symbols); }),
        decode<Symbol>(symbols, [&] { return uid(source.at("itemUid"), symbols); }),
        decode<QuantityBounds>(symbols, [&] { return quantity(source.at("quantity")); })};
}
OrderTarget order_target(const Json &value, SymbolTable &symbols) {
    const auto type = text(value.at("type"));
    if (type == "self")
        return OrderSelf{};
    if (type == "query")
        return OrderQuery{uid(value.at("itemUid"), symbols), distance(value.at("distance"))};
    throw InvalidOperand{"Order target is invalid"};
}
SpaceDestination space_destination(const Json &value, SymbolTable &symbols) {
    if (value.is_string() && value == "previous")
        return PreviousSpace{};
    const auto space_uid = uid(value.at("spaceUid"), symbols);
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
OutcomeLeaf leaf(const Json &source, SymbolTable &symbols) {
    OutcomeLeaf result;
    result.available =
        decode<Symbol>(symbols, [&] { return optional_uid(source, "available", symbols); });
    const auto kind = decode<std::string_view>(symbols, [&] { return text(source.at("type")); });
    if (!kind) {
        result.value = InvalidOutcome{kind.error()};
        return result;
    }
    const auto identifier = [&](const char *key) {
        return decode<Symbol>(symbols, [&] { return uid(source.at(key), symbols); });
    };
    if (*kind == "counter")
        result.value = CounterOutcome{identifier("counterUid"), decode<CounterNumber>(symbols, [&] {
                                          return counter(source.at("delta"));
                                      })};
    else if (*kind == "counter-transfer")
        result.value = CounterTransferOutcome{identifier("counterUid")};
    else if (*kind == "time")
        result.value =
            TimeOutcome{decode<GameTime>(symbols, [&] { return time(source.at("time")); })};
    else if (*kind == "atmosphere")
        result.value = AtmosphereOutcome{identifier("atmosphereUid"), decode<double>(symbols, [&] {
                                             return number(source.at("duration"));
                                         })};
    else if (*kind == "playlist")
        result.value = PlaylistOutcome{identifier("playlistUid")};
    else if (*kind == "remove")
        result.value = RemoveOutcome{};
    else if (*kind == "replace")
        result.value = ReplaceOutcome{identifier("itemUid")};
    else if (*kind == "move")
        result.value = MoveOutcome{decode<std::optional<Selector>>(symbols, [&] {
            const auto value = source.find("target");
            return value == source.end() ? std::optional<Selector>{}
                                         : std::optional{selector(*value, symbols)};
        })};
    else if (*kind == "order")
        result.value = OrderOutcome{identifier("productionUid"), decode<OrderTarget>(symbols, [&] {
                                        return order_target(source.at("target"), symbols);
                                    })};
    else if (*kind == "item")
        result.value =
            ItemOutcome{decode<Placement>(symbols, [&] { return placement(source); }),
                        decode<std::optional<DropDestination>>(
                            symbols, [&] { return destination(source, symbols); }),
                        decode<DropSubject>(symbols, [&] { return subject(source, symbols); })};
    else if (*kind == "space")
        result.value = SpaceOutcome{decode<SpaceDestination>(
            symbols, [&] { return space_destination(source.at("space"), symbols); })};
    else if (*kind == "space-reset")
        result.value = SpaceResetOutcome{
            decode<Symbol>(symbols,
                           [&] { return optional_uid(source, "targetSpaceUid", symbols); }),
            identifier("spaceUid")};
    else
        result.value = InvalidOutcome{{symbols.intern("Unknown Outcome type")}};
    return result;
}
OutcomeRange compile_leaves(const Json &source, OutcomeProgram &program, SymbolTable &symbols) {
    if (!source.is_array())
        throw InvalidOperand{"Ordered leaves are missing"};
    const OutcomeRange range{index_of(program.outcomes.size()), index_of(source.size())};
    for (const auto &value : source)
        program.outcomes.push_back(leaf(value, symbols));
    return range;
}
OutcomeRange compile_rolls(const Json &source, OutcomeProgram &program, SymbolTable &symbols) {
    if (!source.is_array())
        throw InvalidOperand{"Rolls are missing"};
    const OutcomeRange range{index_of(program.rolls.size()), index_of(source.size())};
    for (const auto &value : source) {
        OutcomeRoll roll;
        roll.chance = decode<double>(symbols, [&] {
            const auto chance = number(value.at("chance"));
            if (!std::isfinite(chance) || chance < 0 || chance > 1)
                throw InvalidOperand{"Chance is invalid"};
            return chance;
        });
        roll.outcomes = decode<OutcomeRange>(
            symbols, [&] { return compile_leaves(value.at("outcome"), program, symbols); });
        program.rolls.push_back(roll);
    }
    return range;
}
OutcomeBlock block(const Json &source, OutcomeProgram &program, SymbolTable &symbols,
                   bool weighted) {
    OutcomeBlock result;
    result.form = decode<OutcomeForm>(symbols, [&] { return form(source, true); });
    result.available = decode<Symbol>(
        symbols, [&] { return weighted ? optional_uid(source, "available", symbols) : Symbol{}; });
    result.weight = decode<double>(symbols, [&] {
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
        result.entries = decode<OutcomeRange>(symbols, [&] {
            return *result.form == OutcomeForm::sequence
                       ? compile_leaves(source.at("outcome"), program, symbols)
                       : compile_rolls(source.at("roll"), program, symbols);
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

OutcomeProgram compile_outcome(const Json &source, SymbolTable &symbols,
                               std::pmr::memory_resource *memory) {
    if (!memory)
        throw std::invalid_argument("Outcome compilation requires a memory resource");
    OutcomeProgram program{memory};
    program.form = decode<OutcomeForm>(symbols, [&] { return form(source, false); });
    program.available =
        decode<Symbol>(symbols, [&] { return optional_uid(source, "available", symbols); });
    if (!program.form) {
        program.alternatives = std::unexpected{program.form.error()};
        return program;
    }
    program.alternatives = decode<OutcomeRange>(symbols, [&] {
        if (*program.form == OutcomeForm::roll_set) {
            const auto &sets = source.at("sets");
            if (!sets.is_array())
                throw InvalidOperand{"Weighted sets are missing"};
            program.blocks.reserve(sets.size());
            for (const auto &set : sets)
                program.blocks.push_back(block(set, program, symbols, true));
        } else {
            program.blocks.push_back(block(source, program, symbols, false));
        }
        return OutcomeRange{0, index_of(program.blocks.size())};
    });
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
