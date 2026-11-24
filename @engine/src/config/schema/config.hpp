#pragma once

#include "atmosphere/schema/catalog.hpp"
#include "condition/schema/catalog.hpp"
#include "contact/schema/index.hpp"
#include "counter/schema/catalog.hpp"
#include "definition/schema/reference.hpp"
#include "group/schema/catalog.hpp"
#include "item/schema/catalog.hpp"
#include "outcome/schema/catalog.hpp"
#include "playlist/schema/catalog.hpp"
#include "recipe/schema/catalog.hpp"
#include "space/schema/catalog.hpp"
#include "start/schema/definition.hpp"

namespace serakki::config {

    /*
     * One Session's compiled project. Construct binds authored references to
     * indices in these immutable catalogs. The Session owns them so its
     * live rows can use compiled indices for the lifetime of the game.
     */
    struct Config {
        /* Starting clock and the ordered list of Global Spaces to initialize. */
        start::Definition start{};

        /* Available playlists and the one selected on a new Session. */
        playlist::Catalog playlists{};

        /* Shared Counter definitions used to initialize values and bind rules. */
        counter::Catalog counters;

        /* Project-wide Group indices used in Item membership masks. */
        group::Catalog groups;

        /* Item templates used to initialize live Items and read their rules. */
        item::Catalog items;

        /* Layouts and initial placements used when a Space is opened or reset. */
        space::Catalog spaces;

        /* Atmosphere definitions referenced by layouts and Atmosphere Outcomes. */
        atmosphere::Catalog atmospheres;

        /* Production lines addressed by both Item definitions and live Jobs. */
        recipe::Catalog recipes;

        /* Predicates shared by rule gates and artwork selection. */
        condition::Catalog conditions;

        /* Effect programs shared by Recipes, Intervals and Contact rules. */
        outcome::Catalog outcomes;

        /* Apply/Receive precedence resolved for pairs of Item definitions. */
        contact::Index contacts;
    };

} // namespace serakki::config
