#include "outcome/service/outcome_planner.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <cmath>
#include <exception>
#include <stdexcept>
#include <tuple>
#include <type_traits>
#include <utility>

namespace serakki {
    struct SelectionStorage {
        std::vector<SelectedEffect> effects;
        std::vector<OrderCandidate> candidates;
        std::vector<const ChoiceInstruction *> eligible;
        std::vector<CounterWrite> counters;
        std::optional<OutcomeFrame> frame;
        BoardLocation origin, placement;
        Identity origin_item = 0;
        ItemHandle owner_handle;
        CatalogReference owner_definition;
        bool packet = false;

        void clear() noexcept {
            frame.reset();
            effects.clear();
            candidates.clear();
            eligible.clear();
            counters.clear();
            origin_item = 0;
            owner_handle = {};
            owner_definition = {};
            packet = false;
        }
    };

    namespace {
        template <typename T> const T &read(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }

        struct Self {
            Identity id = 0;
            ItemHandle handle;
            CatalogReference definition;
        };

        Self captured(const OutcomeFrame &frame) {
            if (!frame.reads.self)
                return {};
            const auto &receipt = *frame.reads.self;
            const auto id = receipt.world.item_id(receipt.item);
            if (!id)
                return {};
            const auto slot = receipt.world.item_definition_slot(receipt.item);
            return {id, receipt.item, {receipt.world.catalog().item_at(slot).uid, slot}};
        }

        void require_self(Self self) {
            if (!self.id)
                throw Failure(
                    FailureTag::context,
                    {{FailureField::reason, "missing-self"}},
                    "Outcome Self context is missing."
                );
        }

        bool distance(Reach reach, BoardLocation origin, BoardLocation candidate) noexcept {
            if (reach == Reach::world)
                return true;
            if (origin.space != candidate.space)
                return false;
            const auto dx =
                origin.x > candidate.x ? origin.x - candidate.x : candidate.x - origin.x;
            const auto dy =
                origin.y > candidate.y ? origin.y - candidate.y : candidate.y - origin.y;
            const auto radius = std::max(dx, dy);
            switch (reach) {
            case Reach::board:
                return true;
            case Reach::self:
                return radius == 0;
            case Reach::adjacent:
                return radius == 1;
            case Reach::adjacent_or_two:
                return radius == 1 || radius == 2;
            case Reach::two:
                return radius == 2;
            case Reach::away:
                return radius > 0;
            case Reach::world:
                return true;
            }
            std::unreachable();
        }

        class Selection {
          public:
            Selection(
                const Catalog &catalog,
                Conditions &conditions,
                const OutcomeFrame &frame,
                Random &random,
                SelectionStorage &storage
            )
                : catalog_(catalog), conditions_(conditions), frame_(frame), random_(random),
                  storage_(storage) {
            }

            void prepare(const OutcomeProgram &program) {
                // Header admission belongs before form/choice/body admission and draws.
                if (!gate(program.available))
                    return;
                prepare_admitted(program);
            }

            void prepare_admitted(const OutcomeProgram &program) {
                storage_.packet = program.direct_counters;
                const auto *choice = choose(program);
                if (!choice)
                    return;
                const auto form = read(choice->form);
                const auto entries = read(choice->entries);
                switch (form) {
                case OutcomeForm::sequence:
                    group(catalog_.effects(entries));
                    break;
                case OutcomeForm::chances:
                    for (const auto &chance : catalog_.chances(entries)) {
                        const auto threshold = read(chance.chance);
                        if (threshold == 1 || (threshold != 0 && random_.unit() < threshold))
                            group(catalog_.effects(read(chance.effects)));
                    }
                    break;
                case OutcomeForm::alternatives:
                    throw Failure(FailureCode::runtime, "Selected Outcome group is invalid.");
                }
                if (!storage_.packet && !storage_.effects.empty())
                    storage_.frame.emplace(frame_);
            }

          private:
            void observe_self() {
                if (self_observed_)
                    return;
                self_ = captured(frame_);
                self_observed_ = true;
                storage_.origin_item = self_.id;
                storage_.owner_handle = self_.handle;
                storage_.owner_definition = self_.definition;
            }

            const SelfReceipt &self_receipt() const {
                if (!frame_.reads.self)
                    throw std::logic_error("Admitted Outcome Self lost its captured receipt.");
                return *frame_.reads.self;
            }

            bool gate(const Prepared<CatalogReference> &available) {
                const auto reference = read(available);
                return !reference.uid || conditions_.evaluate(reference, frame_.reads).active;
            }

            const ChoiceInstruction *choose(const OutcomeProgram &program) {
                const auto form = read(program.form);
                const auto choices = catalog_.choices(read(program.choices));
                if (form != OutcomeForm::alternatives)
                    return choices.empty() ? nullptr : &choices.front();
                for (const auto &choice : choices)
                    if (gate(choice.available))
                        storage_.eligible.push_back(&choice);
                if (storage_.eligible.size() <= 1)
                    return storage_.eligible.empty() ? nullptr : storage_.eligible.front();
                double total = 0;
                for (const auto *choice : storage_.eligible)
                    total += read(choice->weight);
                if (!std::isfinite(total))
                    throw Failure(FailureCode::runtime, "Total weight is not finite.");
                const auto ticket = random_.unit() * total;
                double boundary = 0;
                for (const auto *choice : storage_.eligible) {
                    boundary += read(choice->weight);
                    if (ticket < boundary)
                        return choice;
                }
                return storage_.eligible.back();
            }

            std::optional<SelectedDestination>
            destination(const std::optional<Destination> &target) const {
                if (!target)
                    return {};
                SelectedDestination result;
                result.kind = target->kind;
                switch (target->kind) {
                case DestinationKind::previous:
                    result.captured_space = frame_.reads.population.previous_space();
                    break;
                case DestinationKind::parent:
                    result.captured_space = storage_.origin.space;
                    break;
                case DestinationKind::global:
                    result.room = read(target->room);
                    break;
                case DestinationKind::inventory:
                    result.owner_is_self = target->owner == OwnerRole::self;
                    if (result.owner_is_self)
                        require_self(self_);
                    else if (!frame_.interaction_target)
                        throw Failure(
                            FailureTag::context,
                            {{FailureField::reason, "missing-interaction-target"}},
                            "Interaction target context is missing."
                        );
                    result.owner = result.owner_is_self ? self_.id : frame_.interaction_target;
                    result.room = read(target->room);
                    break;
                }
                return result;
            }

            void counter(const CounterEffect &effect) {
                require_self(self_);
                const auto reference = read(effect.counter);
                if (!reference.found())
                    throw Failure(
                        FailureTag::counter,
                        {{FailureField::item_id, self_.id},
                         {FailureField::counter_uid, reference.uid},
                         {FailureField::reason, "missing-counter"}},
                        "Counter is missing from the project catalog."
                    );
                const CounterWrite change{reference, read(effect.delta)};
                if (storage_.packet)
                    storage_.counters.push_back(change);
                else
                    storage_.effects.emplace_back(
                        SelectedCounter{self_.id, self_.handle, self_.definition, change}
                    );
            }

            void order(const OrderEffect &effect) {
                const auto recipe = read(effect.recipe);
                const auto target = read(effect.target);
                SelectedOrder selected;
                selected.recipe = recipe;
                selected.candidates.begin = storage_.candidates.size();
                CatalogReference item = target.item;
                if (target.self) {
                    require_self(self_);
                    item = self_.definition;
                    selected.self = self_.id;
                    selected.subject = OrderSubject::captured_self;
                    storage_.candidates.push_back(
                        {self_.id,
                         self_.handle,
                         self_.definition,
                         self_receipt().world.location(self_.handle)}
                    );
                } else {
                    const auto inspect = [&](ItemHandle handle) {
                        const auto &population = frame_.reads.population;
                        if (population.item_definition_slot(handle) != item.slot)
                            return;
                        const auto origin = population.location(handle);
                        if (distance(target.reach, storage_.origin, origin))
                            storage_.candidates.push_back(
                                {population.item_id(handle), handle, item, origin}
                            );
                    };
                    if (target.reach == Reach::world) {
                        for (auto handle = frame_.reads.population.first_item();
                             handle.slot != no_slot;
                             handle = frame_.reads.population.next_item(handle))
                            inspect(handle);
                    } else if (const auto room =
                                   frame_.reads.population.find_room(storage_.origin.space)) {
                        for (auto handle = frame_.reads.population.first_item(*room);
                             handle.slot != no_slot;
                             handle = frame_.reads.population.next_local_item(handle))
                            inspect(handle);
                    }
                }
                if (!item.found() || !recipe.found() ||
                    catalog_.recipe_at(recipe.slot).owner != item.slot)
                    throw Failure(
                        FailureTag::order_reference,
                        {{FailureField::item_uid, item.uid},
                         {FailureField::production_uid, recipe.uid}},
                        "The selected Item has no referenced Production."
                    );
                const auto rank = [&](const OrderCandidate &candidate) {
                    const auto origin = storage_.origin;
                    const auto x = candidate.origin.x, y = candidate.origin.y;
                    const auto dx = origin.x > x ? origin.x - x : x - origin.x;
                    const auto dy = origin.y > y ? origin.y - y : y - origin.y;
                    return std::tuple{std::max(dx, dy), y, x, candidate.id};
                };
                const auto begin = storage_.candidates.begin() +
                                   static_cast<std::ptrdiff_t>(selected.candidates.begin);
                // Checked ingress and the single issuer make live IDs unique, so the
                // physical-origin rank needs no copied world ordinal as a tie breaker.
                std::sort(
                    begin,
                    storage_.candidates.end(),
                    [&](const auto &left, const auto &right) {
                        return rank(left) < rank(right);
                    }
                );
                selected.candidates.count = storage_.candidates.size() - selected.candidates.begin;
                storage_.effects.emplace_back(selected);
            }

            void drop(const DropEffect &effect) {
                const auto placement = read(effect.placement);
                const auto selected_destination = destination(read(effect.destination));
                const auto &subject = read(effect.subject);
                if (std::holds_alternative<SelfSubject>(subject)) {
                    require_self(self_);
                    storage_.effects.emplace_back(
                        SelectedSelfDrop{self_.id, placement, selected_destination}
                    );
                    return;
                }
                const auto &spawn = std::get<SpawnSubject>(subject);
                const auto target = read(spawn.target);
                const auto item = read(spawn.item);
                const auto bounds = read(spawn.quantity);
                const auto quantity = random_.integer(bounds.minimum, bounds.maximum);
                storage_.effects.emplace_back(
                    SelectedSpawn{item, quantity, placement, selected_destination, target}
                );
            }

            void navigation(const NavigationEffect &effect) {
                const auto &target = read(effect.destination);
                switch (target.kind) {
                case DestinationKind::previous: {
                    const auto instance = frame_.reads.population.previous_space();
                    if (instance)
                        storage_.effects.emplace_back(
                            SelectedNavigation{NavigationKind::captured_instance, instance, 0, {}}
                        );
                    return;
                }
                case DestinationKind::global:
                    storage_.effects.emplace_back(
                        SelectedNavigation{NavigationKind::global, 0, 0, read(target.room)}
                    );
                    return;
                case DestinationKind::inventory:
                    require_self(self_);
                    storage_.effects.emplace_back(
                        SelectedNavigation{NavigationKind::inventory,
                                           0,
                                           self_.id,
                                           read(target.room)}
                    );
                    return;
                case DestinationKind::parent:
                    throw std::logic_error(
                        "A Drop parent destination reached Navigation preparation."
                    );
                }
                std::unreachable();
            }

            void reset(const ResetEffect &effect) {
                const auto target_uid = read(effect.target_room).uid;
                const auto room = read(effect.room);
                auto space = storage_.origin.space;
                if (target_uid) {
                    const auto &context = frame_.reads.context;
                    const auto target = context.find_address(0, target_uid);
                    // Capture absence too. Earlier leaves may initialize this address before reset.
                    space = target ? context.room_id(*target) : 0;
                }
                storage_.effects.emplace_back(SelectedReset{space, room, target_uid});
            }

            void leaf(const EffectValue &effect) {
                std::visit(
                    [&](const auto &value) {
                        using Effect = std::remove_cvref_t<decltype(value)>;
                        if constexpr (std::is_same_v<Effect, CounterEffect>)
                            counter(value);
                        else if constexpr (std::is_same_v<Effect, TransferEffect>) {
                            const auto reference = read(value.counter);
                            if (!reference.found())
                                throw Failure(
                                    FailureTag::counter,
                                    {{FailureField::counter_uid, reference.uid},
                                     {FailureField::reason, "missing-counter"}},
                                    "Transferred Counter is missing from the project catalog."
                                );
                            storage_.effects.emplace_back(SelectedTransfer{self_.id, reference});
                        } else if constexpr (std::is_same_v<Effect, ClockEffect>)
                            storage_.effects.emplace_back(SelectedClock{read(value.time)});
                        else if constexpr (std::is_same_v<Effect, EnvironmentEffect>) {
                            const auto environment = read(value.environment);
                            storage_.effects.emplace_back(
                                SelectedEnvironment{storage_.origin.space,
                                                    environment,
                                                    read(value.duration)}
                            );
                        } else if constexpr (std::is_same_v<Effect, PlaylistEffect>)
                            storage_.effects.emplace_back(SelectedPlaylist{read(value.playlist)});
                        else if constexpr (std::is_same_v<Effect, RetireEffect>)
                            storage_.effects.emplace_back(SelectedRetire{self_.id});
                        else if constexpr (std::is_same_v<Effect, ReplaceEffect>)
                            storage_.effects.emplace_back(
                                SelectedReplace{self_.id, read(value.item)}
                            );
                        else if constexpr (std::is_same_v<Effect, MoveEffect>) {
                            if (frame_.interaction_target)
                                throw Failure(
                                    FailureCode::runtime,
                                    "Move is unavailable in Apply/Receive branches."
                                );
                            require_self(self_);
                            storage_.effects.emplace_back(
                                SelectedMove{self_.id, self_.definition, read(value.target)}
                            );
                        } else if constexpr (std::is_same_v<Effect, OrderEffect>)
                            order(value);
                        else if constexpr (std::is_same_v<Effect, DropEffect>)
                            drop(value);
                        else if constexpr (std::is_same_v<Effect, NavigationEffect>)
                            navigation(value);
                        else if constexpr (std::is_same_v<Effect, ResetEffect>)
                            reset(value);
                        else if constexpr (std::is_same_v<Effect, InvalidEffect>)
                            throw Failure(FailureCode::runtime, value.fault.message);
                        else
                            static_assert(std::is_same_v<Effect, void>);
                    },
                    effect
                );
            }

            void group(std::span<const EffectInstruction> effects) {
                if (!effects.empty())
                    observe_self();
                for (const auto &effect : effects) {
                    // These namespaces precede even a false leaf gate in the contract.
                    if (std::holds_alternative<RetireEffect>(effect.effect) ||
                        std::holds_alternative<ReplaceEffect>(effect.effect) ||
                        std::holds_alternative<TransferEffect>(effect.effect))
                        require_self(self_);
                    if (gate(effect.available))
                        leaf(effect.effect);
                }
            }

            const Catalog &catalog_;
            Conditions &conditions_;
            const OutcomeFrame &frame_;
            Random &random_;
            SelectionStorage &storage_;
            Self self_;
            bool self_observed_ = false;
        };
    } // namespace

    OutcomePlanner::OutcomePlanner(const Catalog &catalog, Conditions &conditions)
        : catalog_(catalog), conditions_(conditions) {
    }

    OutcomePlanner::~OutcomePlanner() = default;

    SelectedPlan
    OutcomePlanner::prepare(CatalogSlot program, const OutcomeFrame &frame, Random &random) {
        return select(program, frame, random, true);
    }

    SelectedPlan OutcomePlanner::prepare_admitted(
        CatalogSlot program,
        const OutcomeFrame &frame,
        Random &random
    ) {
        return select(program, frame, random, false);
    }

    SelectedPlan OutcomePlanner::select(
        CatalogSlot program,
        const OutcomeFrame &frame,
        Random &random,
        bool header
    ) {
        const auto depth = active_;
        if (depth == depths_.size())
            depths_.push_back(std::make_unique<SelectionStorage>());
        auto &storage = *depths_[depth];
        storage.origin = frame.reads.origin.value_or(BoardLocation{});
        storage.placement = frame.placement_origin;
        ++active_;
        try {
            Selection selection(catalog_, conditions_, frame, random, storage);
            if (header)
                selection.prepare(catalog_.outcome(program));
            else
                selection.prepare_admitted(catalog_.outcome(program));
            return SelectedPlan(*this, storage, depth);
        } catch (...) {
            release(depth);
            throw;
        }
    }

    void OutcomePlanner::release(std::size_t depth) noexcept {
        if (!active_ || depth != active_ - 1)
            std::terminate();
        depths_[depth]->clear();
        --active_;
    }

    SelectedPlan::SelectedPlan(
        OutcomePlanner &owner,
        SelectionStorage &storage,
        std::size_t depth
    ) noexcept
        : owner_(&owner), storage_(&storage), depth_(depth) {
    }

    SelectedPlan::SelectedPlan(SelectedPlan &&other) noexcept
        : owner_(std::exchange(other.owner_, nullptr)), storage_(other.storage_),
          depth_(other.depth_) {
    }

    SelectedPlan::~SelectedPlan() {
        if (owner_)
            owner_->release(depth_);
    }

    std::span<const SelectedEffect> SelectedPlan::effects() const noexcept {
        return storage_->effects;
    }

    std::span<const OrderCandidate> SelectedPlan::candidates(CandidateRange range) const {
        const auto candidates = std::span<const OrderCandidate>{storage_->candidates};
        if (range.begin > candidates.size() || range.count > candidates.size() - range.begin)
            throw std::out_of_range("Selected Order range exceeds its active plan.");
        return candidates.subspan(range.begin, range.count);
    }

    std::optional<CounterPacket> SelectedPlan::counter_packet() const noexcept {
        if (!storage_->packet || storage_->counters.empty())
            return {};
        return CounterPacket{storage_->origin_item,
                             storage_->owner_handle,
                             storage_->owner_definition,
                             storage_->counters};
    }

    bool SelectedPlan::needs_observation() const noexcept {
        return storage_->frame.has_value();
    }

    const OutcomeFrame &SelectedPlan::frame() const {
        if (!storage_->frame)
            throw std::logic_error("A read-free Outcome plan has no retained observation.");
        return *storage_->frame;
    }

    BoardLocation SelectedPlan::origin() const noexcept {
        return storage_->origin;
    }

    BoardLocation SelectedPlan::placement_origin() const noexcept {
        return storage_->placement;
    }

    Identity SelectedPlan::origin_item() const noexcept {
        return storage_->origin_item;
    }
} // namespace serakki
