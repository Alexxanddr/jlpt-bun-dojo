const countWords = [
  'one|un|una|uno', 'two|due', 'three|tre', 'four|quattro', 'five|cinque', 'six|sei',
  'seven|sette', 'eight|otto', 'nine|nove', 'ten|dieci', 'eleven|undici', 'twelve|dodici',
];
const count = new RegExp(`\\b(?:\\d+|${countWords.join('|')})\\b`, 'g');
const number = (word) => Number(word) || countWords.findIndex(group => group.split('|').includes(word)) + 1;

export function interpretGoal(input) {
  const request = input.normalize('NFKC').trim().toLowerCase();
  if (!request) return {goal: null};
  const particles = /\b(?:particell[ae]|particles?)\b/.test(request);
  const demonstratives = /\b(?:dimostrativ[ioe]|demonstratives?|ko[\s,・/-]*so[\s,・/-]*a[\s,・/-]*do)\b|こ[\s・、/-]*そ[\s・、/-]*あ[\s・、/-]*ど/.test(request);
  if (!particles && !demonstratives) return {error: 'goalUnknown'};
  if (!particles) return {goal: {particles: null, demonstratives}};
  // A singular article is a count only when it modifies “particle”.
  const counts = [...request.matchAll(count)].filter(match => !/^(un|una|uno|one)$/.test(match[0])
    || /^\s+(?:(?:distinct|different)\s+)?(?:particella|particle)\b/.test(request.slice(match.index + match[0].length)));
  const [first, second] = counts;
  const between = second && request.slice(first.index + first[0].length, second.index).trim();
  const range = !second || /^(?:o|oppure|or|a|to|[-–—/])$/.test(between)
    || (/^(?:e|and)$/.test(between) && /\b(?:between|tra|fra)\b/.test(request.slice(0, first.index)));
  const minimum = first ? number(first[0]) : 4;
  const maximum = second ? number(second[0]) : first ? minimum : 5;
  const suffix = first && request.slice((second || first).index + (second || first)[0].length);
  if (!range || counts.length > 2 || minimum < 1 || maximum > 20 || minimum > maximum
      || /^\s*(?:sentences?|fras[ei])\b/.test(suffix)
      || /\b(?:at least|at most|up to|almeno|al massimo|fino a|without particles|senza particelle|no particles)\b/.test(request)) {
    return {error: 'goalClarifyCount'};
  }
  const distinctRequest = request.replace(/\b(?:not necessarily|not|non necessariamente|non)\s+(?:distinct|different|distint[ei]|divers[ei])\b/g, '');
  const distinct = /\b(?:distinct|different|unique|separate|types of particles|tipi di particelle|no repeats?|no repetitions?|without repetitions?|distint[ei]|divers[ei]|senza ripetizion[ei]|non ripetut[ei])\b/.test(distinctRequest);
  return {goal: {particles: {minimum, maximum, distinct}, demonstratives}};
}
