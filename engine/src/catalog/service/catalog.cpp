#include "catalog/service/catalog.hpp"
#include "wire/service/wire_input.hpp"

#include "session/schema/identity.hpp"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <exception>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <type_traits>
#include <unordered_set>
#include <utility>

namespace serakki {
    namespace {
        struct OutcomeSyntax final : std::exception {};

        [[noreturn]] void malformed_outcome() {
            throw OutcomeSyntax{};
        }

        [[noreturn]] void invalid(const char *message) {
            throw std::invalid_argument(message);
        }

        std::uint32_t address(std::size_t size) {
            if (size >= missing_catalog_slot)
                throw std::length_error("Compiled Catalog capacity exhausted.");
            return static_cast<std::uint32_t>(size);
        }

        double numeric(WireValue value) {
            return value.number();
        }

        std::uint64_t integer(WireValue value) {
            if (!value.is_number())
                invalid("Runtime ID must be a safe integer.");
            const auto number = numeric(value);
            if (!std::isfinite(number) || number < 0 ||
                number > static_cast<double>(last_identity) || std::trunc(number) != number)
                invalid("Runtime ID is outside its safe integer range.");
            return static_cast<std::uint64_t>(number);
        }

        DefinitionId definition_id(WireValue value) {
            if (!value.is_number())
                invalid("Author UID is outside the u32 range.");
            const auto number = numeric(value);
            if (!std::isfinite(number) || number < 1 ||
                number > std::numeric_limits<DefinitionId>::max() || std::trunc(number) != number)
                invalid("Author UID is outside the u32 range.");
            return static_cast<DefinitionId>(number);
        }

        DefinitionId definition_key(std::string_view text) {
            DefinitionId uid = 0;
            const auto result = std::from_chars(text.data(), text.data() + text.size(), uid);
            if (text.empty() || text.front() == '0' || result.ec != std::errc{} ||
                result.ptr != text.data() + text.size() || uid == 0)
                invalid("Author UID record key is not canonical decimal.");
            return uid;
        }

        std::string_view text(WireValue value) {
            return value.string();
        }

        DefinitionId optional_id(WireValue value, const char *key, bool null_is_absent = false) {
            const auto field = value.find(key);
            return !field || (null_is_absent && field->is_null()) ? 0 : definition_id(*field);
        }

        WireValue collection(WireValue value, const char *key) {
            const auto field = value.find(key);
            if (!field)
                return {};
            if (!field->is_array())
                invalid("Functional collection must be an array.");
            return *field;
        }

        WireValue operand(WireValue value, const char *key) {
            return value.find(key).value_or(WireValue{});
        }

        template <typename Read>
        auto retain_fault(Read &&read, const char *message = "Invalid functional Config operand.")
            -> Prepared<decltype(read())> {
            try {
                return read();
            } catch (const CatalogAdmissionError &) {
                throw;
            } catch (const WireShapeError &) {
                return std::unexpected{ProgramFault{message}};
            } catch (const std::invalid_argument &) {
                return std::unexpected{ProgramFault{message}};
            }
        }

        CounterNumber counter_number(WireValue value) {
            const auto result = CounterNumber::admit(numeric(value));
            if (!result)
                invalid("Initial Counter is outside the canonical numeric range");
            return *result;
        }

        Clock clock_value(WireValue value) {
            const auto result = Clock::admit(numeric(value));
            if (!result)
                invalid("Atmosphere phase time is outside the canonical clock");
            return *result;
        }

        Reach reach_value(WireValue value, bool global) {
            const auto name = text(value);
            if (name == "any")
                return Reach::board;
            if (name == "self")
                return Reach::self;
            if (name == "close")
                return Reach::adjacent;
            if (name == "near-close")
                return Reach::adjacent_or_two;
            if (name == "near")
                return Reach::two;
            if (name == "far")
                return Reach::away;
            if (global && name == "spaces")
                return Reach::world;
            invalid(
                global ? "Query distance is invalid" : "Material input requires a Board distance"
            );
        }

        template <typename T>
        std::span<const T> slice(const std::vector<T> &values, ProgramRange range) {
            const auto begin = static_cast<std::size_t>(range.begin);
            const auto count = static_cast<std::size_t>(range.count);
            if (begin > values.size() || count > values.size() - begin)
                throw std::out_of_range("Compiled program range exceeds its Catalog pool.");
            return std::span<const T>{values}.subspan(begin, count);
        }

        CatalogSlot lookup(
            const boost::unordered_flat_map<DefinitionId, CatalogSlot> &index,
            DefinitionId uid
        ) noexcept {
            const auto found = index.find(uid);
            return found == index.end() ? missing_catalog_slot : found->second;
        }
    } // namespace

    // One cold lowering pass owns all mutable program construction. The resulting
    // Catalog exposes only immutable spans and exact definition addresses.
    struct CatalogLowering {
        Catalog &output;
        std::unordered_set<DefinitionId> owned;

        void own(DefinitionId uid) {
            if (!owned.insert(uid).second)
                invalid("Owned AuthorUID definitions must be globally unique.");
        }

        CatalogReference ref(DefinitionId uid, const Catalog::Index &index) const noexcept {
            return {uid, lookup(index, uid)};
        }

        CatalogReference item_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.item_index_);
        }

        CatalogReference room_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.space_index_);
        }

        CatalogReference counter_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.counter_index_);
        }

        CatalogReference condition_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.condition_index_);
        }

        CatalogReference atmosphere_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.atmosphere_index_);
        }

        CatalogReference playlist_ref(DefinitionId uid) const noexcept {
            return ref(uid, output.playlist_index_);
        }

        Selector selector(WireValue value) const {
            const auto kind = text(value.at("type"));
            if (kind == "any")
                return {};
            if (kind == "item")
                return {SelectorKind::item, item_ref(definition_id(value.at("itemUid")))};
            if (kind == "group")
                return {SelectorKind::group,
                        ref(definition_id(value.at("groupUid")), output.group_index_)};
            invalid("Selector type is invalid");
        }

        Query query(WireValue value, bool global = false) const {
            return {selector(value.at("selector")), reach_value(value.at("distance"), global)};
        }

        Prepared<CatalogReference> gate(WireValue value, bool absent = false) const {
            return effect_operand([&] {
                return condition_ref(absent ? 0 : optional_id(value, "available"));
            });
        }

        template <typename Read>
        auto effect_operand(Read &&read) const -> Prepared<decltype(read())> {
            try {
                return read();
            } catch (const WireShapeError &) {
                return std::unexpected{ProgramFault{"Invalid functional Outcome value."}};
            } catch (const OutcomeSyntax &) {
                return std::unexpected{ProgramFault{"Invalid functional Outcome value."}};
            }
        }

        Selector effect_selector(WireValue value) const {
            const auto kind = text(value.at("type"));
            if (kind == "any")
                return {};
            if (kind == "item")
                return {SelectorKind::item, item_ref(definition_id(value.at("itemUid")))};
            if (kind == "group")
                return {SelectorKind::group,
                        ref(definition_id(value.at("groupUid")), output.group_index_)};
            malformed_outcome();
        }

        Reach effect_reach(WireValue value) const {
            try {
                return reach_value(value, false);
            } catch (const std::invalid_argument &) {
                malformed_outcome();
            }
        }

        Destination destination(WireValue value, bool drop) const {
            if (value.is_string() && value == "previous")
                return {DestinationKind::previous, OwnerRole::self, CatalogReference{}};
            // Navigation's authored Space UID is read before its destination tag.
            const auto navigation =
                !drop ? room_ref(definition_id(value.at("spaceUid"))) : CatalogReference{};
            const auto kind = text(value.at("type"));
            if (drop && kind == "parent")
                return {DestinationKind::parent, OwnerRole::self, CatalogReference{}};
            if (kind == "space")
                return {DestinationKind::global,
                        OwnerRole::self,
                        drop ? room_ref(definition_id(value.at("spaceUid"))) : navigation};
            if (kind == "inventory") {
                if (!drop)
                    return {DestinationKind::inventory, OwnerRole::self, navigation};
                const auto owner = text(value.at("owner"));
                if (owner != "self" && owner != "interaction-target")
                    malformed_outcome();
                return {DestinationKind::inventory,
                        owner == "self" ? OwnerRole::self : OwnerRole::interaction_target,
                        effect_operand([&] {
                            return room_ref(definition_id(value.at("spaceUid")));
                        })};
            }
            malformed_outcome();
        }

        EffectInstruction effect(WireValue value) const {
            EffectInstruction result;
            result.available = gate(value);
            const auto tag = effect_operand([&] {
                return text(value.at("type"));
            });
            if (!tag) {
                result.effect = InvalidEffect{tag.error()};
                return result;
            }
            const auto id = [&](const char *field, const Catalog::Index &index) {
                return effect_operand([&] {
                    return ref(definition_id(value.at(field)), index);
                });
            };
            if (*tag == "counter") {
                result.effect =
                    CounterEffect{id("counterUid", output.counter_index_), effect_operand([&] {
                                      const auto number =
                                          CounterNumber::admit(numeric(value.at("delta")));
                                      if (!number)
                                          malformed_outcome();
                                      return *number;
                                  })};
            } else if (*tag == "counter-transfer") {
                result.effect = TransferEffect{id("counterUid", output.counter_index_)};
            } else if (*tag == "time") {
                result.effect = ClockEffect{effect_operand([&] {
                    const auto time = Clock::admit(numeric(value.at("time")));
                    if (!time)
                        malformed_outcome();
                    return *time;
                })};
            } else if (*tag == "atmosphere") {
                result.effect = EnvironmentEffect{id("atmosphereUid", output.atmosphere_index_),
                                                  effect_operand([&] {
                                                      return numeric(value.at("duration"));
                                                  })};
            } else if (*tag == "playlist") {
                result.effect = PlaylistEffect{id("playlistUid", output.playlist_index_)};
            } else if (*tag == "remove") {
                result.effect = RetireEffect{};
            } else if (*tag == "replace") {
                result.effect = ReplaceEffect{id("itemUid", output.item_index_)};
            } else if (*tag == "move") {
                result.effect = MoveEffect{effect_operand([&]() -> std::optional<Selector> {
                    const auto target = value.find("target");
                    return !target ? std::optional<Selector>{}
                                   : std::optional{effect_selector(*target)};
                })};
            } else if (*tag == "order") {
                result.effect =
                    OrderEffect{id("productionUid", output.recipe_index_), effect_operand([&] {
                                    const auto &target = value.at("target");
                                    const auto kind = text(target.at("type"));
                                    if (kind == "self")
                                        return OrderTarget{};
                                    if (kind != "query")
                                        malformed_outcome();
                                    return OrderTarget{
                                        false,
                                        item_ref(definition_id(target.at("itemUid"))),
                                        effect_reach(target.at("distance"))};
                                })};
            } else if (*tag == "item") {
                DropEffect drop;
                drop.placement = effect_operand([&] {
                    const auto selected = value.find("placement");
                    if (!selected || !selected->is_string() || *selected == "drop")
                        return Placement::nearest;
                    if (*selected == "random")
                        return Placement::random;
                    malformed_outcome();
                });
                drop.destination = effect_operand([&]() -> std::optional<Destination> {
                    const auto selected = value.find("destination");
                    return !selected ? std::optional<Destination>{}
                                     : std::optional{destination(*selected, true)};
                });
                drop.subject = effect_operand([&]() -> DropSubject {
                    const auto role = text(value.at("subject"));
                    if (role == "self")
                        return SelfSubject{};
                    if (role != "item")
                        malformed_outcome();
                    return SpawnSubject{
                        effect_operand([&]() -> std::optional<ExplicitTarget> {
                            const auto target = value.find("target");
                            if (!target)
                                return {};
                            return ExplicitTarget{
                                room_ref(definition_id(target->at("spaceUid"))),
                                {integer(target->at("x")), integer(target->at("y"))}};
                        }),
                        id("itemUid", output.item_index_),
                        effect_operand([&] {
                            const auto &count = value.at("quantity");
                            const Quantity bounds{integer(count.at("min")),
                                                  integer(count.at("max"))};
                            if (bounds.minimum == 0 || bounds.minimum > bounds.maximum)
                                malformed_outcome();
                            return bounds;
                        })};
                });
                result.effect = std::move(drop);
            } else if (*tag == "space") {
                result.effect = NavigationEffect{effect_operand([&] {
                    return destination(value.at("space"), false);
                })};
            } else if (*tag == "space-reset") {
                result.effect =
                    ResetEffect{effect_operand([&] {
                                    return room_ref(optional_id(value, "targetSpaceUid"));
                                }),
                                id("spaceUid", output.space_index_)};
            } else {
                result.effect = InvalidEffect{ProgramFault{"Unknown Outcome type"}};
            }
            return result;
        }

        ProgramRange lower_effects(WireValue values) {
            if (!values.is_array())
                malformed_outcome();
            const ProgramRange range{address(output.effects_.size()), address(values.size())};
            for (const auto &value : values)
                output.effects_.push_back(effect(value));
            return range;
        }

        ProgramRange lower_chances(WireValue values) {
            if (!values.is_array())
                malformed_outcome();
            const ProgramRange range{address(output.chances_.size()), address(values.size())};
            for (const auto &value : values) {
                ChanceInstruction instruction;
                instruction.chance = effect_operand([&] {
                    const auto chance = numeric(value.at("chance"));
                    if (!std::isfinite(chance) || chance < 0 || chance > 1)
                        malformed_outcome();
                    return chance;
                });
                instruction.effects = effect_operand([&] {
                    return lower_effects(value.at("outcome"));
                });
                output.chances_.push_back(instruction);
            }
            return range;
        }

        OutcomeForm form(WireValue value, bool choice) const {
            const auto kind = text(value.at("type"));
            if (kind == "sequence")
                return OutcomeForm::sequence;
            if (kind == "roll")
                return OutcomeForm::chances;
            if (!choice && kind == "roll-set")
                return OutcomeForm::alternatives;
            malformed_outcome();
        }

        CatalogSlot lower_outcome(WireValue source) {
            OutcomeProgram program;
            program.form = effect_operand([&] {
                return form(source, false);
            });
            program.available = gate(source);
            if (!program.form) {
                program.choices = std::unexpected{program.form.error()};
            } else {
                program.choices = effect_operand([&] {
                    const bool weighted = *program.form == OutcomeForm::alternatives;
                    const auto begin = address(output.choices_.size());
                    const auto append = [&](WireValue value) {
                        ChoiceInstruction instruction;
                        instruction.form = effect_operand([&] {
                            return form(value, true);
                        });
                        instruction.available = gate(value, !weighted);
                        instruction.weight = effect_operand([&] {
                            if (!weighted)
                                return 1.0;
                            const auto weight = numeric(value.at("weight"));
                            if (!std::isfinite(weight) || weight < 1 ||
                                std::trunc(weight) != weight)
                                malformed_outcome();
                            return weight;
                        });
                        if (!instruction.form)
                            instruction.entries = std::unexpected{instruction.form.error()};
                        else
                            instruction.entries = effect_operand([&] {
                                return *instruction.form == OutcomeForm::sequence
                                           ? lower_effects(value.at("outcome"))
                                           : lower_chances(value.at("roll"));
                            });
                        output.choices_.push_back(instruction);
                    };
                    if (weighted) {
                        const auto &values = source.at("sets");
                        if (!values.is_array())
                            malformed_outcome();
                        for (const auto &value : values)
                            append(value);
                    } else {
                        append(source);
                    }
                    return ProgramRange{begin, address(output.choices_.size() - begin)};
                });
            }
            if (program.form && *program.form == OutcomeForm::alternatives && program.choices) {
                double total = 0;
                for (const auto &choice : slice(output.choices_, *program.choices)) {
                    if (!choice.weight)
                        throw CatalogAdmissionError(
                            "Weighted alternatives require valid positive weights.",
                            true
                        );
                    total += *choice.weight;
                    if (!std::isfinite(total))
                        throw CatalogAdmissionError("Maximum weighted sum must be finite.", true);
                }
            }
            if (program.form && *program.form == OutcomeForm::sequence && program.choices &&
                program.choices->count == 1) {
                const auto &choice = output.choices_.at(program.choices->begin);
                if (choice.form && *choice.form == OutcomeForm::sequence && choice.entries &&
                    choice.entries->count) {
                    program.direct_counters = std::ranges::all_of(
                        slice(output.effects_, *choice.entries),
                        [](const auto &entry) {
                            return entry.available && entry.available->uid == 0 &&
                                   std::holds_alternative<CounterEffect>(entry.effect);
                        }
                    );
                }
            }
            const auto slot = address(output.outcomes_.size());
            output.outcomes_.push_back(program);
            return slot;
        }

        void lower_condition(WireValue source, CatalogSlot owner);
        void link();
        void build(WireValue source);
    };

    void CatalogLowering::lower_condition(WireValue source, CatalogSlot owner) {
        struct Syntax final : std::exception {
            explicit Syntax(const char *value) noexcept : message(value) {
            }

            [[nodiscard]] const char *what() const noexcept override {
                return message;
            }

            const char *message;
        };

        struct Walk {
            WireValue node;
            DefinitionId group;
            std::uint32_t rule, depth;
            bool inverted;
            std::optional<std::uint32_t> head;
            std::size_t child = 0;
            DefinitionId child_group = 0;
            WireValue::Iterator next_child{}, end_child{};
        };

        ConditionProgram program;
        program.uid = definition_id(source.at("uid"));
        program.owner = owner;
        program.code.begin = address(output.code_.size());
        program.probes.begin = address(output.probes_.size());
        program.prerequisites.begin = address(output.prerequisites_.size());
        std::vector<Walk> walk{{source.at("root"), 0, 0, 0, false, {}}};
        DefinitionId current_group = 0;
        std::uint32_t current_rule = 0;
        auto last_hint = missing_catalog_slot;
        bool origin = false;
        const auto fail = [&](ProgramFault fault,
                              std::uint32_t instruction,
                              DefinitionId group,
                              std::uint32_t rule) {
            const auto slot = address(output.faults_.size());
            output.faults_.push_back(fault);
            output.probes_.push_back({ProbeKind::fault, instruction, slot, group, rule});
        };
        const auto select = [&](WireValue value) -> Selector {
            const auto kind = text(value.at("type"));
            if (kind == "any")
                return {};
            if (kind == "item")
                return {SelectorKind::item, item_ref(definition_id(value.at("itemUid")))};
            if (kind == "group")
                return {SelectorKind::group,
                        ref(definition_id(value.at("groupUid")), output.group_index_)};
            throw Syntax{"Selector type is invalid"};
        };
        const auto counter_bound = [&](WireValue node,
                                       const char *key) -> std::optional<CounterNumber> {
            const auto field = node.find(key);
            if (!field)
                return {};
            const auto value = CounterNumber::admit(numeric(*field));
            if (!value)
                throw Syntax{"Counter bound is outside the canonical numeric range"};
            return value;
        };
        const auto count_bound = [&](WireValue node,
                                     const char *key) -> std::optional<std::uint64_t> {
            const auto field = node.find(key);
            return !field ? std::optional<std::uint64_t>{} : integer(*field);
        };
        const auto time_bound = [&](WireValue value) {
            const auto time = Clock::admit(numeric(value));
            if (!time)
                throw Syntax{"Time bound is outside the canonical clock"};
            return *time;
        };
        const auto selector_fault = [](Selector value) -> std::optional<ProgramFault> {
            if (value.kind == SelectorKind::any || value.definition.found())
                return {};
            return ProgramFault{"",
                                value.kind == SelectorKind::item ? FaultReason::missing_item
                                                                 : FaultReason::missing_group,
                                value.definition.uid};
        };
        try {
            while (!walk.empty()) {
                auto &frame = walk.back();
                const auto node = frame.node;
                if (frame.head) {
                    if (frame.next_child != frame.end_child) {
                        const auto child = *frame.next_child;
                        ++frame.next_child;
                        walk.push_back(
                            {child,
                             frame.child_group,
                             address(frame.child++),
                             frame.depth + 1,
                             frame.inverted,
                             {}}
                        );
                    } else {
                        auto &head = output.code_.at(*frame.head);
                        head.end = address(output.code_.size());
                        if (last_hint != missing_catalog_slot && last_hint > *frame.head)
                            head.last_hint = last_hint;
                        walk.pop_back();
                    }
                    continue;
                }
                current_group = frame.group;
                current_rule = frame.rule;
                const auto kind = text(node.at("type"));
                const bool inverted = frame.inverted != node.flag("not", false);
                const auto instruction = address(output.code_.size());
                if (kind == "group") {
                    const auto uid = definition_id(node.at("uid"));
                    const auto &children = node.at("children");
                    if (!children.is_array())
                        throw Syntax{"Group children are missing"};
                    if (children.empty()) {
                        fail(
                            ProgramFault{"", FaultReason::empty_group},
                            instruction,
                            uid,
                            missing_catalog_slot
                        );
                        break;
                    }
                    const auto operation = text(node.at("operator"));
                    if (operation != "and" && operation != "or")
                        throw Syntax{"Group operator is invalid"};
                    ConditionInstruction head;
                    head.code = (operation == "and") != inverted ? ConditionCode::every
                                                                 : ConditionCode::some;
                    output.code_.push_back(head);
                    frame.head = instruction;
                    frame.child_group = uid;
                    frame.next_child = children.begin();
                    frame.end_child = children.end();
                    frame.inverted = inverted;
                    if (frame.depth == missing_catalog_slot - 1)
                        throw Syntax{"Condition nesting capacity exhausted"};
                    program.stack_depth = std::max(program.stack_depth, frame.depth + 1);
                    continue;
                }

                ConditionInstruction entry;
                entry.inverted = inverted;
                entry.group_uid = current_group;
                entry.rule_index = current_rule;
                entry.end = instruction + 1;
                ConditionOperand value;
                bool spatial = false;
                if (kind == "has-counter") {
                    entry.code = ConditionCode::presence;
                    value = PresenceTest{counter_ref(definition_id(node.at("counterUid")))};
                } else if (kind == "counter") {
                    entry.code = ConditionCode::number;
                    value = NumberTest{counter_ref(definition_id(node.at("counterUid"))),
                                       counter_bound(node, "min"),
                                       counter_bound(node, "max"),
                                       node.flag("minInclusive", true),
                                       node.flag("maxInclusive", true)};
                } else if (kind == "time") {
                    entry.code = ConditionCode::clock;
                    value = ClockTest{time_bound(node.at("min")), time_bound(node.at("max"))};
                } else if (kind == "range") {
                    entry.code = ConditionCode::population;
                    spatial = true;
                    const auto &query = node.at("query");
                    const auto selector = select(query.at("selector"));
                    Reach reach;
                    try {
                        reach = reach_value(query.at("distance"), true);
                    } catch (const std::invalid_argument &) {
                        throw Syntax{"Query distance is invalid"};
                    }
                    value = PopulationTest{{selector, reach},
                                           count_bound(node, "min"),
                                           count_bound(node, "max")};
                } else if (kind == "pattern") {
                    entry.code = ConditionCode::neighborhood;
                    spatial = true;
                    const auto &cells = node.at("cells");
                    if (!cells.is_array())
                        throw Syntax{"Pattern cells are missing"};
                    NeighborhoodTest pattern;
                    pattern.cells = {address(output.neighborhood_.size()), address(cells.size())};
                    std::uint16_t typed = 0;
                    for (const auto &cell : cells) {
                        const auto &x = cell.at("dx");
                        const auto &y = cell.at("dy");
                        if (!x.is_number() || !y.is_number())
                            throw Syntax{"Pattern offset is outside its neighborhood"};
                        const auto dx = numeric(x), dy = numeric(y);
                        if (!std::isfinite(dx) || !std::isfinite(dy) || std::trunc(dx) != dx ||
                            std::trunc(dy) != dy || dx < -1 || dx > 1 || dy < -1 || dy > 1)
                            throw Syntax{"Pattern offset is outside its neighborhood"};
                        const auto &expected = cell.at("expect");
                        NeighborhoodCell prepared{static_cast<std::int8_t>(dx),
                                                  static_cast<std::int8_t>(dy),
                                                  expected.is_string() && expected == "empty",
                                                  {}};
                        if (!prepared.empty)
                            prepared.selector = select(expected);
                        const auto bit = static_cast<std::uint16_t>(
                            1U << static_cast<unsigned>((dy + 1) * 3 + dx + 1)
                        );
                        const auto clear = static_cast<std::uint16_t>(~bit);
                        pattern.required &= clear;
                        pattern.empty &= clear;
                        typed &= clear;
                        if (prepared.empty)
                            pattern.empty |= bit;
                        else if (prepared.selector.kind == SelectorKind::any)
                            pattern.required |= bit;
                        else
                            typed |= bit;
                        output.neighborhood_.push_back(prepared);
                    }
                    pattern.occupancy_only = typed == 0;
                    value = pattern;
                } else if (kind == "in-space") {
                    entry.code = ConditionCode::room;
                    spatial = true;
                    value = RoomTest{room_ref(definition_id(node.at("spaceUid")))};
                } else if (kind == "atmosphere-phase") {
                    entry.code = ConditionCode::environment;
                    EnvironmentTest environment{
                        atmosphere_ref(definition_id(node.at("atmosphereUid"))),
                        {optional_id(node, "phaseUid"), missing_catalog_slot},
                        {}};
                    const auto &space = node.at("space");
                    const auto scope = text(space.at("type"));
                    if (scope == "space")
                        environment.named_room = room_ref(definition_id(space.at("spaceUid")));
                    else if (scope != "origin")
                        throw Syntax{"Atmosphere Space type is invalid"};
                    spatial = environment.named_room.uid == 0;
                    value = environment;
                } else {
                    throw Syntax{"Rule type is invalid"};
                }
                entry.operand = address(output.condition_operands_.size());
                output.condition_operands_.push_back(value);
                output.code_.push_back(entry);

                std::optional<ProgramFault> fault;
                if (const auto *population = std::get_if<PopulationTest>(&value))
                    fault = selector_fault(population->query.selector);
                if (const auto *pattern = std::get_if<NeighborhoodTest>(&value))
                    for (const auto &cell : slice(output.neighborhood_, pattern->cells)) {
                        if (cell.empty)
                            continue;
                        fault = selector_fault(cell.selector);
                        if (fault)
                            break;
                    }
                if (const auto *room = std::get_if<RoomTest>(&value); room && !room->room.found())
                    fault = ProgramFault{"", FaultReason::missing_space, room->room.uid};
                if (auto *environment = std::get_if<EnvironmentTest>(&value)) {
                    const auto *atmosphere = output.atmosphere(environment->environment.uid);
                    if (environment->named_room.uid && !environment->named_room.found())
                        fault = ProgramFault{"",
                                             FaultReason::missing_space,
                                             environment->named_room.uid};
                    else if (!atmosphere)
                        fault = ProgramFault{"",
                                             FaultReason::missing_atmosphere,
                                             environment->environment.uid};
                    else if (environment->phase.uid) {
                        const auto phase = std::ranges::find(
                            atmosphere->phases,
                            environment->phase.uid,
                            &CatalogPhase::uid
                        );
                        if (phase == atmosphere->phases.end())
                            fault = ProgramFault{"",
                                                 FaultReason::missing_phase,
                                                 environment->environment.uid,
                                                 environment->phase.uid};
                    }
                }
                if (fault) {
                    const bool item_failure = fault->reason == FaultReason::missing_item;
                    fail(
                        *fault,
                        instruction,
                        item_failure ? 0 : current_group,
                        item_failure ? missing_catalog_slot : current_rule
                    );
                    break;
                }
                if (spatial && !origin) {
                    output.probes_.push_back(
                        {ProbeKind::origin, instruction, entry.operand, current_group, current_rule}
                    );
                    origin = true;
                }
                if (const auto *counter = std::get_if<NumberTest>(&value)) {
                    output.probes_.push_back(
                        {ProbeKind::counter,
                         instruction,
                         entry.operand,
                         current_group,
                         current_rule}
                    );
                    output.prerequisites_.push_back({counter->counter, instruction});
                } else if (std::holds_alternative<PresenceTest>(value)) {
                    output.probes_.push_back(
                        {ProbeKind::counter,
                         instruction,
                         entry.operand,
                         current_group,
                         current_rule}
                    );
                }
                if (node.flag("hasHint", false)) {
                    output.code_.back().hint = true;
                    last_hint = instruction;
                }
                walk.pop_back();
            }
        } catch (const Syntax &failure) {
            fail(
                ProgramFault{failure.message},
                address(output.code_.size()),
                current_group,
                current_rule
            );
        } catch (const WireShapeError &) {
            fail(
                ProgramFault{"Invalid functional Condition shape."},
                address(output.code_.size()),
                current_group,
                current_rule
            );
        }
        program.code.count = address(output.code_.size() - program.code.begin);
        program.probes.count = address(output.probes_.size() - program.probes.begin);
        program.prerequisites.count =
            address(output.prerequisites_.size() - program.prerequisites.begin);
        output.conditions_.push_back(program);
    }

    void CatalogLowering::build(WireValue source) {
        const auto &authored_items = source.at("items");
        if (!authored_items.is_object())
            invalid("Functional Item catalog must be an object.");
        output.items_.reserve(authored_items.size());
        for (const auto entry : authored_items) {
            CatalogItem item;
            item.uid = definition_key(entry.key());
            item.slot = address(output.items_.size());
            own(item.uid);
            if (const auto uid = entry.find("uid"); uid && definition_id(*uid) != item.uid)
                invalid("Item record key and UID differ.");
            output.item_index_.emplace(item.uid, item.slot);
            for (const auto &group : collection(entry, "groups"))
                item.groups.push_back({definition_id(group), missing_catalog_slot});
            for (const auto &counter : collection(entry, "counters")) {
                CounterReceipt receipt{counter_number(counter.at("initial")), {}};
                if (const auto bound = counter.find("min"); bound) {
                    receipt.bounds.minimum = counter_number(*bound).units();
                    receipt.bounds.present |= CounterBounds::has_minimum;
                }
                if (const auto bound = counter.find("max"); bound) {
                    receipt.bounds.maximum = counter_number(*bound).units();
                    receipt.bounds.present |= CounterBounds::has_maximum;
                }
                if (!receipt.bounds.admits(receipt.value))
                    invalid("Initial Counter violates its bounds.");
                item.counters.push_back({counter_ref(definition_id(counter.at("uid"))), receipt});
            }
            // Every authored row has already been admitted in source order. Fresh
            // Items share this immutable last-value, UID-sorted default membership.
            std::stable_sort(
                item.counters.begin(),
                item.counters.end(),
                [](const auto &left, const auto &right) {
                    return left.counter.uid < right.counter.uid;
                }
            );
            std::size_t distinct = 0;
            for (std::size_t index = 0; index < item.counters.size(); ++index) {
                const auto &counter = item.counters[index];
                if (distinct && item.counters[distinct - 1].counter.uid == counter.counter.uid)
                    item.counters[distinct - 1] = counter;
                else
                    item.counters[distinct++] = counter;
            }
            item.counters.resize(distinct);
            output.items_.push_back(std::move(item));
        }
        const auto &rooms = source.at("spaces");
        if (!rooms.is_array())
            invalid("Functional Spaces must be an array.");
        output.spaces_.reserve(rooms.size());
        for (const auto &value : rooms) {
            CatalogSpace room;
            room.uid = definition_id(value.at("uid"));
            room.slot = address(output.spaces_.size());
            own(room.uid);
            output.space_index_.emplace(room.uid, room.slot);
            const auto width = integer(value.at("width"));
            const auto height = integer(value.at("height"));
            if (width == 0 || width > 64 || height == 0 || height > 64)
                invalid("Space dimensions must be between 1 and 64.");
            room.width = static_cast<std::uint8_t>(width);
            room.height = static_cast<std::uint8_t>(height);
            room.atmosphere = atmosphere_ref(optional_id(value, "atmosphereUid", true));
            const auto row = width == 64 ? ~std::uint64_t{} : (std::uint64_t{1} << width) - 1;
            std::fill_n(room.enabled_rows.begin(), height, row);
            for (const auto &cell : collection(value, "mask")) {
                const GridPoint point{integer(cell.at("x")), integer(cell.at("y"))};
                if (!room.contains(point))
                    invalid("Space mask is invalid.");
                room.enabled_rows[static_cast<std::size_t>(point.y)] &=
                    ~(std::uint64_t{1} << point.x);
                room.mask.push_back(point);
            }
            if (room.mask.size() == width * height)
                invalid("Space must retain an enabled cell.");
            room.board = retain_fault([&] {
                const auto &board = value.at("board");
                if (!board.is_array())
                    invalid("Space initial Board must be an array");
                std::vector<CatalogSpawn> initial;
                initial.reserve(board.size());
                for (const auto &cell : board)
                    initial.push_back(
                        {{integer(cell.at("x")), integer(cell.at("y"))},
                         item_ref(definition_id(cell.at("itemUid")))}
                    );
                return initial;
            });
            output.spaces_.push_back(std::move(room));
        }
        for (const auto &value : collection(source, "atmospheres")) {
            CatalogAtmosphere atmosphere;
            atmosphere.uid = definition_id(value.at("uid"));
            own(atmosphere.uid);
            output.atmosphere_index_.emplace(atmosphere.uid, address(output.atmospheres_.size()));
            for (const auto &phase : value.at("lighting").at("phases")) {
                const auto uid = definition_id(phase.at("uid"));
                own(uid);
                atmosphere.phases.push_back({uid, clock_value(phase.at("time"))});
            }
            output.atmospheres_.push_back(std::move(atmosphere));
        }
        const auto definitions = [&](const char *key, auto &values, auto &index) {
            for (const auto &value : collection(source, key)) {
                const auto uid = definition_id(value.at("uid"));
                own(uid);
                index.emplace(uid, address(values.size()));
                values.push_back(uid);
            }
        };
        definitions("counters", output.counters_, output.counter_index_);
        definitions("groups", output.groups_, output.group_index_);
        if (const auto music = source.find("music"); music && !music->is_null()) {
            const auto playlists = music->at("playlists");
            if (!playlists.is_object())
                invalid("Functional playlists must be an object.");
            for (const auto playlist : playlists) {
                const auto uid = definition_key(playlist.key());
                own(uid);
                output.playlist_index_.emplace(uid, address(output.playlists_.size()));
                output.playlists_.push_back(uid);
            }
            output.default_playlist_ =
                playlist_ref(optional_id(*music, "defaultPlaylistUid", true));
        }
        const auto &startup = source.at("start");
        output.startup_.current_space = room_ref(definition_id(startup.at("currentSpaceUid")));
        output.startup_.time = retain_fault([&] {
            return clock_value(startup.at("time"));
        });
        std::unordered_set<DefinitionId> initial;
        for (const auto &value : collection(startup, "initialSpaceUids")) {
            const auto room = room_ref(definition_id(value));
            if (!room.found() || !initial.insert(room.uid).second)
                invalid("Initial Space UIDs are invalid or repeated.");
            output.startup_.initial_spaces.push_back(room);
        }
        if (!initial.contains(output.startup_.current_space.uid))
            invalid("Current Space UID must be among initial Spaces.");

        auto authored = authored_items.begin();
        for (auto &item : output.items_) {
            const auto value = *authored;
            ++authored;
            if (const auto production = value.find("production");
                production && !production->is_null()) {
                item.production_present = true;
                const auto &lines = production->at("lines");
                if (!lines.is_array())
                    invalid("Production lines must be an array");
                for (const auto &line : lines) {
                    CatalogRecipe recipe;
                    recipe.uid = definition_id(line.at("uid"));
                    recipe.owner = item.slot;
                    recipe.duration_ms = integer(line.at("runtimeMs"));
                    recipe.available = condition_ref(optional_id(line, "available", true));
                    recipe.run_while = condition_ref(optional_id(line, "runWhile", true));
                    recipe.visible = condition_ref(optional_id(line, "visible", true));
                    recipe.ui = retain_fault([&] {
                        const auto name = text(line.at("ui"));
                        if (name == "default")
                            return LineUi::standard;
                        if (name == "simple")
                            return LineUi::simple;
                        invalid("Production UI is invalid");
                    });
                    const auto &input = line.at("input");
                    if (!input.is_array())
                        invalid("Production inputs must be an array");
                    for (const auto &material : input) {
                        if (material.at("type") != "materials")
                            invalid("Production input type is invalid");
                        recipe.materials.push_back(
                            {query(material.at("query")), integer(material.at("quantity"))}
                        );
                    }
                    recipe.outcome = lower_outcome(operand(line, "outcome"));
                    const auto slot = address(output.recipes_.size());
                    item.recipes.push_back(slot);
                    output.recipe_index_.emplace(recipe.uid, slot);
                    output.recipes_.push_back(std::move(recipe));
                }
                for (const auto slot : item.recipes)
                    own(output.recipes_[slot].uid);
            }
            item.intervals = retain_fault([&] {
                std::vector<CatalogInterval> intervals;
                for (const auto &entry : collection(value, "interval")) {
                    intervals.push_back(
                        {retain_fault([&] {
                             return definition_id(entry.at("uid"));
                         }),
                         retain_fault([&] {
                             return integer(entry.at("intervalMs"));
                         }),
                         lower_outcome(entry),
                         missing_catalog_slot}
                    );
                }
                return intervals;
            });
            if (item.intervals) {
                std::vector<DefinitionId> ids;
                for (const auto &interval : *item.intervals)
                    if (interval.uid) {
                        own(*interval.uid);
                        ids.push_back(*interval.uid);
                    }
                std::ranges::sort(ids);
                item.interval_receipts.resize(ids.size());
                for (std::size_t interval_index = 0; interval_index < item.intervals->size();
                     ++interval_index) {
                    auto &interval = (*item.intervals)[interval_index];
                    if (interval.uid) {
                        interval.receipt_slot = address(
                            static_cast<std::size_t>(
                                std::ranges::lower_bound(ids, *interval.uid) - ids.begin()
                            )
                        );
                        item.interval_receipts[interval.receipt_slot] = address(interval_index);
                    }
                }
            }
            item.interactions = retain_fault([&] {
                std::vector<CatalogContact> contacts;
                for (const auto &entry : collection(value, "interactions")) {
                    CatalogContact contact;
                    contact.header = retain_fault([&] {
                        const auto uid = definition_id(entry.at("uid"));
                        const auto on = text(entry.at("on"));
                        if (on != "apply" && on != "receive")
                            invalid("Interaction direction is invalid");
                        return ContactHeader{uid,
                                             on == "apply" ? ContactOn::apply : ContactOn::receive,
                                             selector(entry.at("selector"))};
                    });
                    if (const auto branch = entry.find("dragged"); branch && !branch->is_null())
                        contact.dragged = lower_outcome(*branch);
                    if (const auto branch = entry.find("receiver"); branch && !branch->is_null())
                        contact.receiver = lower_outcome(*branch);
                    contacts.push_back(std::move(contact));
                }
                return contacts;
            });
            if (item.interactions)
                for (const auto &contact : *item.interactions)
                    if (contact.header)
                        own(contact.header->uid);
            item.ui = retain_fault([&] {
                const auto name = text(value.at("ui"));
                if (name == "detail")
                    return ItemUi::detail;
                if (name == "action")
                    return ItemUi::action;
                if (name == "production")
                    return ItemUi::production;
                invalid("Item UI is invalid");
            });
            item.trigger = retain_fault([&] {
                const auto name = text(value.at("trigger"));
                if (name == "open")
                    return ItemTrigger::open;
                if (name == "action")
                    return ItemTrigger::action;
                invalid("Item trigger is invalid");
            });
            item.artwork = retain_fault([&] {
                const auto &artwork = value.at("artwork");
                CatalogArtwork result;
                result.material = definition_id(artwork.at("materialUid"));
                for (const auto &entry : collection(artwork, "alternatives"))
                    result.alternatives.push_back(
                        {condition_ref(definition_id(entry.at("conditionUid"))),
                         definition_id(entry.at("materialUid"))}
                    );
                return result;
            });
            for (const auto &condition : collection(value, "conditions")) {
                const auto uid = definition_id(condition.at("uid"));
                own(uid);
                std::vector<WireValue> pending{condition.at("root")};
                while (!pending.empty()) {
                    const auto node = pending.back();
                    pending.pop_back();
                    if (node.at("type") == "group") {
                        own(definition_id(node.at("uid")));
                        for (const auto &child : node.at("children"))
                            pending.push_back(child);
                    }
                }
                const auto slot = address(output.conditions_.size());
                output.condition_index_.emplace(uid, slot);
                item.conditions.push_back(slot);
                lower_condition(condition, item.slot);
            }
        }
        link();
    }

    void CatalogLowering::link() {
        const auto resolve = [&](CatalogReference &value, const Catalog::Index &index) {
            value.slot = lookup(index, value.uid);
        };
        const auto selected = [&](Selector &value) {
            if (value.kind == SelectorKind::item)
                resolve(value.definition, output.item_index_);
            else if (value.kind == SelectorKind::group)
                resolve(value.definition, output.group_index_);
        };
        const auto available = [&](Prepared<CatalogReference> &value) {
            if (value)
                resolve(*value, output.condition_index_);
        };
        const auto destination = [&](Destination &value) {
            if (value.room)
                resolve(*value.room, output.space_index_);
        };
        for (auto &item : output.items_) {
            for (auto &group : item.groups) {
                resolve(group, output.group_index_);
                if (group.found())
                    item.indexed_groups.push_back(group.slot);
            }
            std::ranges::sort(item.indexed_groups);
            const auto repeated = std::ranges::unique(item.indexed_groups);
            item.indexed_groups.erase(repeated.begin(), repeated.end());
            for (auto &counter : item.counters)
                resolve(counter.counter, output.counter_index_);
            if (item.artwork)
                for (auto &alternative : item.artwork->alternatives)
                    resolve(alternative.condition, output.condition_index_);
            item.default_receipts_valid =
                std::ranges::all_of(
                    item.counters,
                    [](const auto &counter) {
                        return counter.counter.found() &&
                               counter.receipt.bounds.admits(counter.receipt.value);
                    }
                ) &&
                item.intervals && item.interval_receipts.size() == item.intervals->size() &&
                std::ranges::all_of(*item.intervals, [](const auto &interval) {
                    return interval.uid && interval.period_ms && *interval.period_ms >= 100 &&
                           *interval.period_ms <= last_identity &&
                           interval.receipt_slot != missing_catalog_slot;
                });
            if (item.interactions)
                for (auto &contact : *item.interactions)
                    if (contact.header)
                        selected(contact.header->selector);
        }
        for (auto &room : output.spaces_) {
            resolve(room.atmosphere, output.atmosphere_index_);
            room.initial_board_valid = room.board.has_value();
            if (room.board) {
                std::array<std::uint64_t, 64> occupied{};
                for (auto &spawn : *room.board) {
                    resolve(spawn.item, output.item_index_);
                    if (!spawn.item.found() ||
                        !output.items_[spawn.item.slot].default_receipts_valid)
                        room.initial_board_valid = false;
                    if (!room.contains(spawn.cell)) {
                        room.initial_board_valid = false;
                        continue;
                    }
                    auto &row = occupied[static_cast<std::size_t>(spawn.cell.y)];
                    const auto bit = UINT64_C(1) << spawn.cell.x;
                    if (row & bit)
                        room.initial_board_valid = false;
                    row |= bit;
                }
            }
        }
        for (auto &recipe : output.recipes_) {
            resolve(recipe.available, output.condition_index_);
            resolve(recipe.run_while, output.condition_index_);
            resolve(recipe.visible, output.condition_index_);
            for (auto &material : recipe.materials)
                selected(material.query.selector);
        }
        for (auto &value : output.condition_operands_) {
            std::visit(
                [&](auto &test) {
                    using Test = std::remove_cvref_t<decltype(test)>;
                    if constexpr (std::is_same_v<Test, PresenceTest> ||
                                  std::is_same_v<Test, NumberTest>) {
                        resolve(test.counter, output.counter_index_);
                    } else if constexpr (std::is_same_v<Test, PopulationTest>) {
                        selected(test.query.selector);
                    } else if constexpr (std::is_same_v<Test, RoomTest>) {
                        resolve(test.room, output.space_index_);
                    } else if constexpr (std::is_same_v<Test, EnvironmentTest>) {
                        resolve(test.environment, output.atmosphere_index_);
                        resolve(test.named_room, output.space_index_);
                        if (const auto *atmosphere = output.atmosphere(test.environment.uid)) {
                            const auto phase = std::ranges::find(
                                atmosphere->phases,
                                test.phase.uid,
                                &CatalogPhase::uid
                            );
                            if (phase != atmosphere->phases.end())
                                test.phase.slot = address(
                                    static_cast<std::size_t>(phase - atmosphere->phases.begin())
                                );
                        }
                    }
                },
                value
            );
        }
        for (auto &cell : output.neighborhood_)
            selected(cell.selector);
        for (auto &prerequisite : output.prerequisites_)
            resolve(prerequisite.counter, output.counter_index_);
        for (auto &program : output.outcomes_)
            available(program.available);
        for (auto &choice : output.choices_)
            available(choice.available);
        for (auto &entry : output.effects_) {
            available(entry.available);
            std::visit(
                [&](auto &effect) {
                    using Effect = std::remove_cvref_t<decltype(effect)>;
                    if constexpr (std::is_same_v<Effect, CounterEffect> ||
                                  std::is_same_v<Effect, TransferEffect>) {
                        if (effect.counter)
                            resolve(*effect.counter, output.counter_index_);
                    } else if constexpr (std::is_same_v<Effect, EnvironmentEffect>) {
                        if (effect.environment)
                            resolve(*effect.environment, output.atmosphere_index_);
                    } else if constexpr (std::is_same_v<Effect, PlaylistEffect>) {
                        if (effect.playlist)
                            resolve(*effect.playlist, output.playlist_index_);
                    } else if constexpr (std::is_same_v<Effect, ReplaceEffect>) {
                        if (effect.item)
                            resolve(*effect.item, output.item_index_);
                    } else if constexpr (std::is_same_v<Effect, MoveEffect>) {
                        if (effect.target && *effect.target)
                            selected(**effect.target);
                    } else if constexpr (std::is_same_v<Effect, OrderEffect>) {
                        if (effect.recipe)
                            resolve(*effect.recipe, output.recipe_index_);
                        if (effect.target)
                            resolve(effect.target->item, output.item_index_);
                    } else if constexpr (std::is_same_v<Effect, DropEffect>) {
                        if (effect.destination && *effect.destination)
                            destination(**effect.destination);
                        if (effect.subject)
                            if (auto *subject = std::get_if<SpawnSubject>(&*effect.subject)) {
                                if (subject->item)
                                    resolve(*subject->item, output.item_index_);
                                if (subject->target && *subject->target)
                                    resolve((**subject->target).room, output.space_index_);
                            }
                    } else if constexpr (std::is_same_v<Effect, NavigationEffect>) {
                        if (effect.destination)
                            destination(*effect.destination);
                    } else if constexpr (std::is_same_v<Effect, ResetEffect>) {
                        if (effect.target_room)
                            resolve(*effect.target_room, output.space_index_);
                        if (effect.room)
                            resolve(*effect.room, output.space_index_);
                    }
                },
                entry.effect
            );
        }
    }

    Catalog::Catalog(WireValue source) {
        try {
            CatalogLowering{*this, {}}.build(source);
        } catch (const CatalogAdmissionError &) {
            throw;
        } catch (const WireShapeError &) {
            throw CatalogAdmissionError("Invalid functional Config shape.");
        } catch (const std::invalid_argument &error) {
            throw CatalogAdmissionError(error.what());
        }
    }

    const CatalogItem *Catalog::item(DefinitionId uid) const noexcept {
        const auto slot = item_slot(uid);
        return slot == missing_catalog_slot ? nullptr : &items_[slot];
    }

    const CatalogSpace *Catalog::space(DefinitionId uid) const noexcept {
        const auto slot = space_slot(uid);
        return slot == missing_catalog_slot ? nullptr : &spaces_[slot];
    }

    const CatalogAtmosphere *Catalog::atmosphere(DefinitionId uid) const noexcept {
        const auto slot = lookup(atmosphere_index_, uid);
        return slot == missing_catalog_slot ? nullptr : &atmospheres_[slot];
    }

    bool Catalog::has_playlist(DefinitionId uid) const noexcept {
        return playlist_index_.contains(uid);
    }

    CatalogSlot Catalog::item_slot(DefinitionId uid) const noexcept {
        return lookup(item_index_, uid);
    }

    CatalogSlot Catalog::space_slot(DefinitionId uid) const noexcept {
        return lookup(space_index_, uid);
    }

    CatalogSlot Catalog::counter_slot(DefinitionId uid) const noexcept {
        return lookup(counter_index_, uid);
    }

    CatalogSlot Catalog::group_slot(DefinitionId uid) const noexcept {
        return lookup(group_index_, uid);
    }

    CatalogReference Catalog::counter_reference(DefinitionId uid) const noexcept {
        return {uid, counter_slot(uid)};
    }

    const CatalogRecipe *Catalog::recipe(CatalogSlot owner, DefinitionId uid) const noexcept {
        const auto slot = lookup(recipe_index_, uid);
        return slot != missing_catalog_slot && recipes_[slot].owner == owner ? &recipes_[slot]
                                                                             : nullptr;
    }

    CatalogSlot Catalog::recipe_slot(CatalogSlot owner, DefinitionId uid) const noexcept {
        const auto slot = lookup(recipe_index_, uid);
        return slot != missing_catalog_slot && recipes_[slot].owner == owner ? slot
                                                                             : missing_catalog_slot;
    }

    const ConditionProgram *Catalog::condition(CatalogSlot owner, DefinitionId uid) const noexcept {
        const auto slot = lookup(condition_index_, uid);
        return slot != missing_catalog_slot && conditions_[slot].owner == owner ? &conditions_[slot]
                                                                                : nullptr;
    }

    std::span<const ConditionInstruction> Catalog::code(ProgramRange range) const {
        return slice(code_, range);
    }

    std::span<const AdmissionProbe> Catalog::probes(ProgramRange range) const {
        return slice(probes_, range);
    }

    std::span<const NumericPrerequisite> Catalog::prerequisites(ProgramRange range) const {
        return slice(prerequisites_, range);
    }

    std::span<const NeighborhoodCell> Catalog::neighborhood(ProgramRange range) const {
        return slice(neighborhood_, range);
    }

    std::span<const ChoiceInstruction> Catalog::choices(ProgramRange range) const {
        return slice(choices_, range);
    }

    std::span<const ChanceInstruction> Catalog::chances(ProgramRange range) const {
        return slice(chances_, range);
    }

    std::span<const EffectInstruction> Catalog::effects(ProgramRange range) const {
        return slice(effects_, range);
    }
} // namespace serakki
