import type { Category } from './types'

export type CategoryMeta = {
  key: Category
  /** Tab label, e.g. "Birding" */
  label: string
  /** Page heading, split into a plain first word and an italic accent */
  titleLead: string
  titleAccent: string
  /** Short description under the heading */
  description: string
  /** Noun for counts: "6 species", "4 aircraft" */
  itemNoun: 'species' | 'aircraft'
  /** Placeholder for the search box */
  searchPlaceholder: string
  /** Label for the species/type column in the index */
  subjectLabel: string
  /** Stat tile: total count */
  statLabel: string
  /** Stat tile: date of the most recently added entry */
  newestLabel: string
  /** Label for the species/scientific-name fields */
  identifierLabel: string
  identifierItalic: boolean
  /** Accent colours (hex + "r g b" for rgb() use) */
  accent: string
  accent2: string
  accentRgb: string
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  birding: {
    key: 'birding',
    label: 'Birding',
    titleLead: 'Birding',
    titleAccent: 'life list',
    description:
      "Birds I've photographed, grouped by species, with the date and location I first saw each one and the camera settings for every shot.",
    itemNoun: 'species',
    searchPlaceholder: 'Search species, places…',
    subjectLabel: 'Species',
    statLabel: 'Species',
    newestLabel: 'Latest lifer',
    identifierLabel: 'Scientific name',
    identifierItalic: true,
    accent: '#86d993',
    accent2: '#3fb9a5',
    accentRgb: '134 217 147',
  },
  fishing: {
    key: 'fishing',
    label: 'Fishing',
    titleLead: 'Fishing',
    titleAccent: 'life list',
    description:
      "Fish I've caught, grouped by species, with the date and general location I first caught each one.",
    itemNoun: 'species',
    searchPlaceholder: 'Search species, places…',
    subjectLabel: 'Species',
    statLabel: 'Species',
    newestLabel: 'Newest species',
    identifierLabel: 'Scientific name',
    identifierItalic: true,
    accent: '#5fd6c6',
    accent2: '#5b9bf2',
    accentRgb: '95 214 198',
  },
  planespotting: {
    key: 'planespotting',
    label: 'Planespotting',
    titleLead: 'Planespotting',
    titleAccent: 'list',
    description:
      "Aircraft I've photographed, grouped by type and registration, with the airline, location and date of each first sighting.",
    itemNoun: 'aircraft',
    searchPlaceholder: 'Search aircraft, places…',
    subjectLabel: 'Aircraft',
    statLabel: 'Aircraft',
    newestLabel: 'Newest type',
    identifierLabel: 'Registration',
    identifierItalic: false,
    accent: '#b7a2ff',
    accent2: '#ff8fbe',
    accentRgb: '183 162 255',
  },
}

export const CATEGORY_ORDER: Category[] = ['birding', 'fishing', 'planespotting']
