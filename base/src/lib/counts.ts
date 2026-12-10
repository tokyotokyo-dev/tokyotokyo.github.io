import { productCountForms } from '../data/settings'
import type { CountForms, StoreSettings } from '../data/settings'

const pluralRules = new Intl.PluralRules('ru')

export function formatCount(quantity: number, forms: CountForms = productCountForms): string {
  const rule = pluralRules.select(quantity)
  return `${quantity} ${forms[rule === 'one' ? 0 : rule === 'few' ? 1 : 2]}`
}

export function categoryCountForms(settings: StoreSettings, category: string): CountForms {
  return Object.hasOwn(settings.categoryUnits, category) ? settings.categoryUnits[category] : productCountForms
}

// Different categories can share a unit (e.g. summer and winter shoes).
// Mixed units have no common specific noun, so use the general product count.
export function commonCountForms(settings: StoreSettings, categories: string[]): CountForms {
  if (!categories.length) return productCountForms
  const first = categoryCountForms(settings, categories[0])
  return categories.every(category => categoryCountForms(settings, category).every((form, index) => form === first[index]))
    ? first : productCountForms
}
