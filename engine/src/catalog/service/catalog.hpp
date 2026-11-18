#pragma once

#include "catalog/schema/condition_program.hpp"
#include "catalog/schema/outcome_program.hpp"

#include <array>
#include <boost/unordered/unordered_flat_map.hpp>
#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki {
    class WireValue;

    struct CatalogInitialCounter {
        CatalogReference counter;
        CounterReceipt receipt;
    };

    struct CatalogMaterial {
        Query query;
        std::uint64_t quantity = 0;
    };
    enum class LineUi : std::uint8_t { standard, simple };

    struct CatalogRecipe {
        DefinitionId uid = 0;
        CatalogSlot owner = missing_catalog_slot;
        std::uint64_t duration_ms = 0;
        CatalogReference available, run_while, visible;
        std::vector<CatalogMaterial> materials;
        CatalogSlot outcome = missing_catalog_slot;
        Prepared<LineUi> ui;
    };

    struct CatalogInterval {
        Prepared<DefinitionId> uid;
        Prepared<std::uint64_t> period_ms;
        CatalogSlot outcome = missing_catalog_slot;
        std::uint32_t receipt_slot = missing_catalog_slot;
    };
    enum class ContactOn : std::uint8_t { apply, receive };

    struct ContactHeader {
        DefinitionId uid = 0;
        ContactOn on = ContactOn::apply;
        Selector selector;
    };

    struct CatalogContact {
        Prepared<ContactHeader> header;
        std::optional<CatalogSlot> dragged, receiver;
    };
    enum class ItemUi : std::uint8_t { detail, action, production };
    enum class ItemTrigger : std::uint8_t { open, action };

    struct CatalogMaterialAlternative {
        CatalogReference condition;
        DefinitionId material = 0;
    };

    struct CatalogArtwork {
        DefinitionId material = 0;
        std::vector<CatalogMaterialAlternative> alternatives;
    };

    struct CatalogItem {
        DefinitionId uid = 0;
        CatalogSlot slot = missing_catalog_slot;
        std::vector<CatalogReference> groups;
        std::vector<CatalogSlot> indexed_groups;
        std::vector<CatalogInitialCounter> counters;
        std::vector<CatalogSlot> conditions;
        bool production_present = false;
        std::vector<CatalogSlot> recipes;
        Prepared<std::vector<CatalogInterval>> intervals;
        std::vector<CatalogSlot> interval_receipts;
        Prepared<std::vector<CatalogContact>> interactions;
        Prepared<ItemUi> ui;
        Prepared<ItemTrigger> trigger;
        Prepared<CatalogArtwork> artwork;
        // Proof about default receipts only; execution faults remain deferred.
        bool default_receipts_valid = false;
    };

    struct CatalogSpawn {
        GridPoint cell;
        CatalogReference item;
    };

    struct CatalogSpace {
        DefinitionId uid = 0;
        CatalogSlot slot = missing_catalog_slot;
        std::uint8_t width = 0, height = 0;
        std::vector<GridPoint> mask;
        std::array<std::uint64_t, 64> enabled_rows{};
        CatalogReference atmosphere;
        Prepared<std::vector<CatalogSpawn>> board;
        // Final authored layout/default proof, independent of runtime grid status.
        bool initial_board_valid = false;

        [[nodiscard]] bool contains(GridPoint point) const noexcept {
            return point.x < 64U && point.y < enabled_rows.size() && point.x < width &&
                   point.y < height &&
                   (enabled_rows[static_cast<std::size_t>(point.y)] &
                    (std::uint64_t{1} << point.x)) != 0;
        }
    };

    struct CatalogPhase {
        DefinitionId uid = 0;
        Clock time;
    };

    struct CatalogAtmosphere {
        DefinitionId uid = 0;
        std::vector<CatalogPhase> phases;
    };

    struct CatalogStartup {
        CatalogReference current_space;
        Prepared<Clock> time;
        std::vector<CatalogReference> initial_spaces;
    };

    // Immutable authored definitions and typed executable pools outlive the borrowed
    // message used during construction.
    class Catalog {
      public:
        explicit Catalog(WireValue source);
        Catalog(const Catalog &) = delete;
        Catalog &operator=(const Catalog &) = delete;

        [[nodiscard]] std::span<const CatalogItem> items() const noexcept {
            return items_;
        }

        [[nodiscard]] std::span<const CatalogSpace> spaces() const noexcept {
            return spaces_;
        }

        [[nodiscard]] std::span<const CatalogAtmosphere> atmospheres() const noexcept {
            return atmospheres_;
        }

        [[nodiscard]] std::span<const DefinitionId> counters() const noexcept {
            return counters_;
        }

        [[nodiscard]] std::span<const DefinitionId> groups() const noexcept {
            return groups_;
        }

        [[nodiscard]] std::span<const DefinitionId> playlists() const noexcept {
            return playlists_;
        }

        [[nodiscard]] bool has_playlist(DefinitionId uid) const noexcept;

        [[nodiscard]] const CatalogStartup &startup() const noexcept {
            return startup_;
        }

        [[nodiscard]] CatalogReference default_playlist() const noexcept {
            return default_playlist_;
        }

        [[nodiscard]] const CatalogItem *item(DefinitionId uid) const noexcept;
        [[nodiscard]] const CatalogSpace *space(DefinitionId uid) const noexcept;
        [[nodiscard]] const CatalogAtmosphere *atmosphere(DefinitionId uid) const noexcept;

        [[nodiscard]] const CatalogItem &item_at(CatalogSlot slot) const {
            return items_.at(slot);
        }

        [[nodiscard]] const CatalogSpace &space_at(CatalogSlot slot) const {
            return spaces_.at(slot);
        }

        [[nodiscard]] const CatalogAtmosphere &atmosphere_at(CatalogSlot slot) const {
            return atmospheres_.at(slot);
        }

        [[nodiscard]] CatalogSlot item_slot(DefinitionId uid) const noexcept;
        [[nodiscard]] CatalogSlot space_slot(DefinitionId uid) const noexcept;
        [[nodiscard]] CatalogSlot counter_slot(DefinitionId uid) const noexcept;
        [[nodiscard]] CatalogSlot group_slot(DefinitionId uid) const noexcept;
        [[nodiscard]] CatalogReference counter_reference(DefinitionId uid) const noexcept;
        [[nodiscard]] const CatalogRecipe *recipe(CatalogSlot owner,
                                                  DefinitionId uid) const noexcept;
        [[nodiscard]] CatalogSlot recipe_slot(CatalogSlot owner, DefinitionId uid) const noexcept;

        [[nodiscard]] const CatalogRecipe &recipe_at(CatalogSlot slot) const {
            return recipes_.at(slot);
        }

        [[nodiscard]] const ConditionProgram *condition(CatalogSlot owner,
                                                        DefinitionId uid) const noexcept;

        [[nodiscard]] const ConditionProgram &condition_at(CatalogSlot slot) const {
            return conditions_.at(slot);
        }

        [[nodiscard]] const OutcomeProgram &outcome(CatalogSlot slot) const {
            return outcomes_.at(slot);
        }

        [[nodiscard]] const CatalogInterval &interval_at_receipt(CatalogSlot owner,
                                                                 CatalogSlot receipt) const {
            const auto &item = items_.at(owner);
            return item.intervals.value().at(item.interval_receipts.at(receipt));
        }

        [[nodiscard]] std::span<const ConditionInstruction> code(ProgramRange range) const;
        [[nodiscard]] std::span<const AdmissionProbe> probes(ProgramRange range) const;
        [[nodiscard]] std::span<const NumericPrerequisite> prerequisites(ProgramRange range) const;
        [[nodiscard]] std::span<const NeighborhoodCell> neighborhood(ProgramRange range) const;

        [[nodiscard]] const ConditionOperand &condition_operand(std::uint32_t index) const {
            return condition_operands_.at(index);
        }

        [[nodiscard]] const ProgramFault &fault(std::uint32_t index) const {
            return faults_.at(index);
        }

        [[nodiscard]] std::span<const ChoiceInstruction> choices(ProgramRange range) const;
        [[nodiscard]] std::span<const ChanceInstruction> chances(ProgramRange range) const;
        [[nodiscard]] std::span<const EffectInstruction> effects(ProgramRange range) const;

      private:
        friend struct CatalogLowering;
        using Index = boost::unordered_flat_map<DefinitionId, CatalogSlot>;
        std::vector<CatalogItem> items_;
        std::vector<CatalogSpace> spaces_;
        std::vector<CatalogAtmosphere> atmospheres_;
        std::vector<CatalogRecipe> recipes_;
        std::vector<DefinitionId> counters_, groups_, playlists_;
        Index item_index_, space_index_, atmosphere_index_, counter_index_, group_index_,
            playlist_index_;
        Index condition_index_, recipe_index_;
        CatalogStartup startup_;
        CatalogReference default_playlist_;
        std::vector<ConditionProgram> conditions_;
        std::vector<ConditionInstruction> code_;
        std::vector<ConditionOperand> condition_operands_;
        std::vector<AdmissionProbe> probes_;
        std::vector<NumericPrerequisite> prerequisites_;
        std::vector<NeighborhoodCell> neighborhood_;
        std::vector<ProgramFault> faults_;
        std::vector<OutcomeProgram> outcomes_;
        std::vector<ChoiceInstruction> choices_;
        std::vector<ChanceInstruction> chances_;
        std::vector<EffectInstruction> effects_;
    };
} // namespace serakki
