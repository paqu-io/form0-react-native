// Text matching for choice pickers: search ignoring case and accents, as on web.

/**
 * Lower case without accents, so "forli" matches "Forlì".
 * @param {unknown} text
 * @returns {string}
 */
export function foldText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * The options whose label contains the query, ignoring case and accents. An empty query keeps
 * them all.
 * @template {{ label: string }} T
 * @param {T[]} options
 * @param {string} query
 * @returns {T[]}
 */
export function filterOptions(options, query) {
  const needle = foldText(query).trim();
  if (!needle) return options;
  return options.filter((option) => foldText(option.label).includes(needle));
}
