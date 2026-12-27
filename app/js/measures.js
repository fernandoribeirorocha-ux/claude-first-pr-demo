// Números de uma frase que podem virar desenho: de um valor a outro, dois valores lado a lado, parte de um todo.
// Só usa números escritos na frase e só compara o que tem a mesma unidade. Na dúvida, não desenha. Módulo puro.
import { findNumbers } from './numbers.js';

const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TYPES = ['percent', 'currency', 'number'];
const FROM = /(^|[^\p{L}])(de|desde|from)\s+$/u;
const TO = /(^|[^\p{L}])(para|to|hasta)\s+$/u;
// Palavras que põem dois valores em comparação. "e", sozinho, só junta parcelas em dinheiro.
const AGAINST = /\b(contra|ante|embora|enquanto|versus|vs|frente a|em vez de|em comparacao|comparad[oa]s?|previst[oa]s?|orcad[oa]s?|planejad[oa]s?|abaixo d[aeo]s?|acima d[aeo]s?|against|compared|while|whereas|planned|budgeted|instead of|below|above|frente|mientras|aunque|previstos?)\b/;
// Variação não é tamanho: "3,3% abaixo", "queda de 12%".
const DELTA_AFTER = /^\s*(a mais|a menos|abaixo|acima|maior|menor|mais|menos|superior|inferior|below|above|more|less|higher|lower|de (aumento|queda|reducao|crescimento|desconto|economia))\b/;
const DELTA_BEFORE = /\b(cresc\w*|aument\w*|redu\w*|queda|cai\w*|sub\w*|economi\w*|vari\w*|desconto|reajust\w*|grew|fell|rose|increas\w*|decreas\w*|drop\w*|growth)( (de|em|by|of|in))?\s*$/;
const RANGE = /^\s*(a|ate|–|-|—|to|ou|or)\s*$/;
// Parte de um todo: "71% dos pedidos", "38% do total".
const WHOLE = /^\s*(d[ao]s?|de (los|las)|of (the|all|our)|del)\s+\p{L}{3,}/u;
const RATE = /\b(margem|juros|taxa|inflacao|meta|desconto|rentabilidade|margin|interest|rate|target|inflation|tasa)\b/;

const unitOf = (n) => plain(n.unit).replace(/s$/, '');
const alike = (a, b) => a.type === b.type && (unitOf(a) === unitOf(b) || (a.type === 'number' && !a.unit && Boolean(b.unit)));

/** null, ou { kind: 'mudanca'|'comparacao'|'parte', values: [{ text, share }] }; share vai de 0 a 1 na mesma régua. */
export function measureOf(text, lang = 'pt-BR') {
  const input = String(text ?? '');
  const all = findNumbers(input, lang).filter((n) => TYPES.includes(n.type) && typeof n.value === 'number' && !n.ordinal);
  if (!all.length || all.some((n) => n.value < 0)) return null;
  const before = (n) => plain(input.slice(0, n.index));
  const after = (n) => plain(input.slice(n.index + n.text.length));
  const bars = (kind, a, b) => {
    const top = a.type === 'percent' && Math.max(a.value, b.value) <= 100 ? 100 : Math.max(a.value, b.value);
    const low = Math.min(a.value, b.value);
    if (!(top > 0) || low <= 0 || Math.max(a.value, b.value) / low > 30 || a.value === b.value) return null;
    const unit = a.unit || a.type !== 'number' ? '' : ` ${b.unit || ''}`.trimEnd();
    const word = (n) => input.slice(n.index, n.index + n.text.length).trim();
    return { kind, values: [{ text: word(a) + (word(a).endsWith(unit.trim()) ? '' : unit), share: a.value / top }, { text: word(b), share: b.value / top }] };
  };

  for (let i = 0; i + 1 < all.length; i += 1) {
    const [a, b] = [all[i], all[i + 1]];
    const between = plain(input.slice(a.index + a.text.length, b.index));
    if (alike(a, b) && FROM.test(before(a)) && TO.test(between) && between.split(/\s+/).length <= 8 && !/[.;]\s/.test(between)) return bars('mudanca', a, b);
  }
  const sizes = all.filter((n) => !(n.type === 'percent' && (DELTA_AFTER.test(after(n)) || DELTA_BEFORE.test(before(n)))));
  for (const type of ['currency', 'percent', 'number']) {
    const same = sizes.filter((n) => n.type === type && (type !== 'number' || n.unit));
    if (same.length !== 2) continue;
    const [a, b] = same;
    const between = plain(input.slice(a.index + a.text.length, b.index));
    if (!alike(a, b) || RANGE.test(between) || /[.;:]\s/.test(between)) continue;
    const parts = type === 'percent' ? Math.abs(a.value + b.value - 100) < 0.05 : type === 'currency' && /\s(e|and|y)\s/.test(between);
    // A palavra que compara vem entre os dois valores ou logo depois do segundo ("R$ 18 mil previstos").
    if (parts || AGAINST.test(between) || AGAINST.test(after(b).split(/\s+/).slice(0, 3).join(' '))) return bars('comparacao', a, b);
  }
  const percents = all.filter((n) => n.type === 'percent');
  if (percents.length === 1 && sizes.includes(percents[0])) {
    const [n] = percents;
    if (n.value > 0 && n.value <= 100 && WHOLE.test(after(n)) && !RATE.test(before(n))) return { kind: 'parte', values: [{ text: input.slice(n.index, n.index + n.text.length).trim(), share: n.value / 100 }] };
  }
  return null;
}
