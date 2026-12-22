const NBSP = '\u00a0';

/** Espaces insécables du français : « : ; ? ! % € » et les guillemets ne passent jamais seuls à la ligne. */
export function frenchSpacing(text: string): string {
  // `::` ouvre un format ICU (`{d, date, ::yMMMd}`), pas une phrase.
  return text.replace(/ (?=[;?!»%€]|:(?!:))/g, NBSP).replace(/« /g, `«${NBSP}`);
}

type Messages = { [key: string]: string | Messages };

const done = new WeakMap<object, Messages>();

/** Même arbre de messages, espacé à la française ; calculé une fois par processus. */
export function spaceFrenchMessages(messages: Messages): Messages {
  const known = done.get(messages);
  if (known) return known;
  const walk = (node: Messages): Messages =>
    Object.fromEntries(Object.entries(node).map(([key, value]) => [key, typeof value === 'string' ? frenchSpacing(value) : walk(value)]));
  const spaced = walk(messages);
  done.set(messages, spaced);
  return spaced;
}
