// Verificação das regras R2-R25 (docs/PADRAO.md) sobre o deck e as cenas já diagramadas.
import { findNumbers, findWordNumbers, parseNumber } from './numbers.js';
import { saysContrast } from './figures.js';
import {
  norm, root, cites, findBlock, resolveChart, resolveTable, evalExpr, exprLiterals, slideCalc, tableFacts, timeKey,
  cellText, looksForecast, isTimeColumn, isTotalRow, isNumericColumn, MAX_CATEGORIES, MAX_PIE_SLICES,
} from './data.js';

export const LIMITS = {
  live: {
    label: 'Ao vivo', wordsWarn: 40, wordsBlock: 60, items: 4, steps: 4, tableRows: 5, tableCols: 4,
    floors: { title: 28, body: 24, label: 18, table: 18, source: 10, footer: 10, pagenum: 10, number: 24 },
  },
  read: {
    label: 'Documento', wordsWarn: 150, wordsBlock: Infinity, items: 6, steps: 6, tableRows: 10, tableCols: 6,
    floors: { title: 22, body: 14, label: 12, table: 12, source: 10, footer: 10, pagenum: 10, number: 14 },
  },
};
export const TITLE_WORDS = 15;
const SLIDE_W = 13.333;
const SLIDE_H = 7.5;
const MARGIN = 0.5;
const EPS = 0.01;

const TOPIC_TITLE_TYPES = new Set(['cover', 'agenda', 'section', 'appendix']);
const isContent = (slide) => !TOPIC_TITLE_TYPES.has(slide.type);
const modeOf = (deck, opts) => ((opts?.mode || deck?.mode) === 'live' ? 'live' : 'read');
const base = (lang) => String(lang || 'pt').slice(0, 2).toLowerCase();
const list = (value) => (Array.isArray(value) ? value : []);
export const wordCount = (text) => (String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}.,'’%/-]*/gu) || []).length;

// ================================================================ verbo conjugado

const PT_IRREGULAR = `é são foi foram era eram será serão seria seriam seja sejam está estão esteve estava estavam estará estarão
tem têm teve tiveram tinha tinham terá terão teria há houve havia haverá vai vão ia iam pode podem pôde puderam podia poderá poderão poderia
deve devem devia deverá deverão deveria faz fazem fez fizeram fazia fará farão faria traz trazem trouxe trouxeram trará trarão
dá dão deu deram dava dará darão diz dizem disse disseram dirá quer querem quis sabe sabem soube vê veem viu viram vem vêm veio vieram virá virão
põe põem pôs puseram propõe propõem propôs supõe compõe compõem expõe impõe impôs dispõe mantém mantêm manteve mantiveram manterá
reteve retiveram obtém obteve obtiveram contém contêm detém detêm retém sai saem saiu saíram cai caem caiu caíram cairá subtrai atrai atraem atraiu
constrói construiu construíram destrói possui possuem inclui incluem incluiu contribui contribuem contribuiu distribui distribuiu substitui substituiu
reduz reduzem reduziu produz produzem produziu conduz traduz introduz existe existem cabe cabem coube vale valem perde perdem lê leem
segue seguem sobe sobem subiu consome consomem descobre cobre cobrem prefere preferem somos temos estamos vamos podemos devemos fazemos queremos precisamos fomos tivemos basta resta falta sobra convém`;
const PT_REGULAR = `acelerar aceitar acabar acompanhar aconselhar acumular adequar adiar adotar afastar afetar agravar agregar agrupar ajudar ajustar
alcançar alinhar alocar alterar ameaçar ampliar analisar andar antecipar anular apoiar apontar apresentar aprovar aproximar armazenar arrecadar assinar assumir
atacar atender atingir atrapalhar atrasar atuar aumentar autorizar avaliar avançar baixar barrar beneficiar bloquear buscar calcular cancelar capturar causar
chegar cobrar cobrir colocar combinar começar comparar compensar completar comprar comprometer comprovar comunicar concentrar concluir concordar condicionar conectar confirmar
conquistar conseguir considerar consolidar consumir contar continuar contratar contrariar controlar convergir converter coordenar corresponder corrigir cortar crescer criar cruzar cumprir custar
decidir declarar definir deixar demandar demonstrar demorar depender derrubar desacelerar descer descobrir descrever desperdiçar destacar destinar determinar diferenciar dificultar diminuir direcionar disparar dispensar
divergir dividir dobrar dominar durar economizar elevar eliminar empatar encarecer encerrar encolher encontrar encurtar enfrentar engajar entrar entregar envolver equilibrar equivaler errar escalar escolher
esgotar espalhar esperar estabelecer estabilizar estimar estourar evitar evoluir exceder executar exigir expandir expirar explicar explorar expor facilitar faltar favorecer fechar ficar finalizar financiar fixar focar
formar fornecer fortalecer funcionar ganhar garantir gastar gerar gerir herdar identificar igualar impactar impedir implantar implicar importar impulsionar indicar inferir influenciar informar iniciar integrar interromper investir
isolar juntar justificar lançar levar liberar liderar ligar limitar localizar lucrar manter marcar medir melhorar mostrar mudar multiplicar nascer negociar obedecer ocorrer ocupar oferecer operar optar orientar oscilar
pagar parecer participar passar pedir penalizar permanecer permitir pertencer pesar piorar planejar poupar preceder precisar predominar prejudicar preservar prever priorizar processar prometer propiciar proteger provar provocar
puxar quebrar questionar realizar recair receber reclamar recomendar reconhecer recuar recuperar reforçar registrar regular rejeitar render renovar reorganizar repetir representar requerer resistir resolver responder responsabilizar restringir
resultar retomar retornar reunir revelar reverter revisar romper sair separar servir significar simplificar sinalizar sofrer solicitar somar sugerir superar suportar surgir suspender sustentar tender terminar tirar tornar totalizar trabalhar transferir
transformar travar trocar ultrapassar unificar usar utilizar validar variar vencer vender verificar viabilizar vigorar vincular violar virar visitar voltar aquecer esfriar atualizar automatizar padronizar centralizar descentralizar responder incorporar respeitar atribuir listar resumir tratar notar resolver corroer eleger proceder acontecer aparecer esclarecer persistir coincidir equiparar abranger absorver adquirir aderir admitir alertar almejar apurar arcar assegurar atrair auditar aumentar basear bater causar ceder citar classificar compreender compor conceder conferir constar constatar construir consultar contemplar contestar convencer dedicar deter detectar diferir discutir dispor eliminar embarcar emitir empregar encaminhar enviar escrever esperar estender examinar falar falhar fabricar homologar hospedar implementar indagar instalar intensificar interessar interferir julgar justificar lembrar levantar manter mapear migrar minimizar maximizar montar obrigar observar organizar parar perceber perdurar perguntar pertencer pressionar privilegiar procurar projetar propor publicar qualificar reajustar receber recolher recorrer redefinir redistribuir reforçar relacionar relatar remeter remover repassar repor retirar retornar rever roubar saltar satisfazer selecionar sentir situar subir sobrecarregar submeter subsidiar suprir supervisionar tolerar tratar treinar trazer unir valer valorizar visar zerar`;
// Formas iguais a substantivos ou adjetivos comuns: só contam como verbo em posição de verbo.
const PT_HOMOGRAPH = new Set(`compra conta entrega reforma pesquisa oferta marca troca melhora ajuda demanda baixa busca causa prova reserva forma soma volta visita
nota lista consulta escala aposta multa cobra fixa paga completa junta falta sobra era liga falha fala alerta garantia dispensa procura lança estima monta`.split(/\s+/));

function conjugate(infinitives) {
  const out = new Set();
  for (const verb of infinitives.split(/\s+/)) {
    const stem = verb.slice(0, -2);
    const ending = verb.slice(-2);
    const suffixes = ending === 'ar'
      ? ['a', 'am', 'ou', 'aram', 'ava', 'avam', 'ará', 'arão', 'aria', 'ariam', 'amos']
      : ending === 'er'
        ? ['e', 'em', 'eu', 'eram', 'ia', 'iam', 'erá', 'erão', 'eria', 'eriam', 'emos']
        : ['e', 'em', 'iu', 'iram', 'ia', 'iam', 'irá', 'irão', 'iria', 'iriam', 'imos'];
    for (const s of suffixes) out.add(stem + s);
  }
  return out;
}
const PT_VERBS = conjugate(PT_REGULAR);
for (const form of PT_IRREGULAR.split(/\s+/)) PT_VERBS.add(form);
// "para" é quase sempre preposição e "IA" é sigla.
for (const form of ['para', 'ia', 'iam']) PT_VERBS.delete(form);
const PT_IMPERATIVES = new Set(PT_REGULAR.split(/\s+/).map((v) => v.slice(0, -2) + (v.endsWith('ar') ? 'e' : 'a')));
const PT_NOT_VERB = /^(ou|museu|europeu|seu|meu|teu|eu|pneu|ateu|judeu|verão|oitava|escrava|trava|gravam|pará|ceará|economia|companhia|parceria)$/;
const PT_VERB_SUFFIX = /(?:[a-zà-ÿ]{2,}ou|[a-zà-ÿ]{2,}(?:aram|eram|iram|íram|avam|ariam|eriam|iriam)|[a-zà-ÿ]{2,}(?:ará|erá|irá|arão|erão|irão)|[a-zà-ÿ]{2,}[ei]u|[a-zà-ÿ]{3,}ava)$/;
const PT_BEFORE_NOUN = new Set(`o a os as um uma uns umas de do da dos das em no na nos nas ao à aos às por pelo pela pelos pelas para com sem sob sobre entre até e ou
este esta esse essa aquele aquela seu sua seus suas nosso nossa cada toda todo todas todos qualquer nenhuma nenhum outra outro mesma mesmo por contra após desde`.split(/\s+/));
const PT_ADJECTIVE_BEFORE = new Set(['maior', 'menor', 'nova', 'novo', 'primeira', 'segunda', 'última', 'próxima']);

const EN_VERBS = new Set(`is are was were be has have had do does did will would can could should must may might needs need shows show grew grow grows fell fall falls rose rise rises
drives drive drove cuts cut leads lead led keeps keep kept makes make made takes take took gives give gave holds hold held wins win won loses lose lost pays pay paid costs cost
accounts account exceeds exceed remains remain reaches reach falls beats beat meets meet met misses miss requires require reduces reduce saves save increases increase drops drop
improves improve depends depend delivers deliver concentrates generates generate represents represent supports support allows allow helps help explains explain comes come came goes go went
proposes propose proposed belongs belong fits fit serves serve expires expire waits wait asks ask recommends recommend spends spend spent brings bring brought sells sell sold buys buy bought sets set stands stand works work moves move changes change starts start ends end proves prove confirms confirm means mean offers offer
doubles double tops top runs run ran gets get got sees see saw becomes become became slows slow outpaces outperforms lags beats covers cover creates create`.split(/\s+/));
const EN_NOUNISH = new Set(`need show rise fall drive cut lead make take hold win pay cost account reach beat miss save increase drop deliver support help change start end work move offer set stand run top double cover
fits fit waits wait asks needs shows falls rises drives cuts leads accounts changes starts ends works moves offers sets stands runs tops covers increases drops supports`.split(/\s+/));
const ES_VERBS = new Set(`es son fue fueron era está están tiene tienen tuvo hay hubo va van puede pueden debe deben hace hacen hizo cae caen cayó sube suben crece crecen creció
concentra concentran reduce reducen redujo aumenta aumentan genera generan exige exigen representa representan necesita necesitan supera superan muestra muestran permite permiten cuesta sigue siguen llega llegan paga pagan pierde pierden gana ganan queda quedan pasa pasan`.split(/\s+/));

const TOPIC_LABEL = /^(resultados?|introducao|contexto|visao geral|panorama|analise|objetivos?|metodologia|conclus(ao|oes)|consideracoes|proximos passos|recomendac(ao|oes)|sumario|resumo|agenda|cenario|dados|indicadores|graficos?|tabelas?|comparativo|comparacao|cronograma|historico|desafios|oportunidades|beneficios|riscos|premissas|escopo|orcamento|equipe|anexos?|results?|introduction|overview|background|analysis|objectives?|methodology|conclusions?|next steps|recommendations?|summary|executive summary|data|risks|timeline|resultado|introduccion|analisis|resumen|conclusiones)\b/;

/** 'yes' | 'unsure' | 'no' | 'unknown' (idioma sem léxico). É heurística: na dúvida, o chamador avisa e não bloqueia. */
export function finiteVerb(title, lang = 'pt-BR') {
  // "São Paulo" não é o verbo ser.
  const words = (String(title ?? '').replace(/(^|\s)São\s+(?=\p{Lu})/gu, '$1').toLowerCase().match(/[a-zà-ÿ’']+/g) || []);
  if (!words.length) return 'no';
  const language = base(lang);
  if (language === 'en') {
    if (words.some((w) => /^(isn|aren|wasn|weren|don|doesn|didn|won|can|couldn|shouldn|hasn|haven)['’]t$|['’](s|re|ll|ve)$/.test(w) && !/s['’]$/.test(w) && !/[a-z]{3,}['’]s$/.test(w))) return 'yes';
    let unsure = false;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (EN_VERBS.has(w)) {
        if (!EN_NOUNISH.has(w) || (i > 0 && !/^(the|a|an|of|in|on|to|for|and|with|by|this|our|its|their|new|total|net)$/.test(words[i - 1]) && i < words.length - 1)) return 'yes';
        unsure = true;
      } else if (/[a-z]{2,}ed$/.test(w) && !/^(need|speed|seed|feed|breed|indeed|hundred|based|related|limited|red)$/.test(w) && i > 0) return 'yes';
      else if (i > 0 && i < words.length - 1 && /[a-z]{3,}s$/.test(w)) unsure = true;
    }
    return unsure && !TOPIC_LABEL.test(norm(title)) ? 'unsure' : 'no';
  }
  if (language === 'es') {
    if (words.some((w, i) => ES_VERBS.has(w) || (i > 0 && /[a-zà-ÿ]{2,}(ó|aron|ieron|ará|erá|irá|arán|erán|irán|aba|aban)$/.test(w)))) return 'yes';
    return words.length <= 3 || TOPIC_LABEL.test(norm(title)) ? 'no' : 'unsure';
  }
  if (language !== 'pt') return 'unknown';

  let unsure = false;
  if (PT_IMPERATIVES.has(words[0]) && /^(o|a|os|as|um|uma|seu|sua|já)$/.test(words[1] || '')) return 'yes';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const afterNounMarker = i > 0 && PT_BEFORE_NOUN.has(words[i - 1]);
    if (PT_VERBS.has(w)) {
      if (!PT_HOMOGRAPH.has(w)) return 'yes';
      if (i > 0 && !afterNounMarker && !PT_ADJECTIVE_BEFORE.has(words[i - 1]) && i < words.length - 1) return 'yes';
      continue;
    }
    if (PT_VERB_SUFFIX.test(w) && !PT_NOT_VERB.test(w)) return 'yes';
    if (i > 0 && !afterNounMarker && i < words.length - 1 && /^[a-zà-ÿ]{4,}(a|e|am|em)$/.test(w) && !/^(acima|ainda|agora|onde|quase|hoje|cerca|fora|antes)$|(dade|gem|ncia|ção|ória|ente|mente|ável|ível|ica|iva|ora|ária|ada|ida|osa)$/.test(w)) unsure = true;
  }
  return unsure && !TOPIC_LABEL.test(norm(title)) ? 'unsure' : 'no';
}

// ================================================================ números, datas e origem

const CURRENCY = /(R\$|US\$|U\$|C\$|€|£|¥|\$|\bBRL\b|\bUSD\b|\bEUR\b)/;
const CURRENCY_NAME = { 'R$': 'BRL', BRL: 'BRL', 'US$': 'USD', 'U$': 'USD', $: '$', USD: 'USD', '€': 'EUR', EUR: 'EUR', '£': 'GBP', '¥': 'JPY', 'C$': 'CAD' };
const currencyOf = (text) => CURRENCY_NAME[String(text ?? '').match(CURRENCY)?.[1]] || '';
const sameCurrency = (a, b) => a === b || a === '$' || b === '$' || !a || !b;

function unitMultiplier(text) {
  const t = norm(text);
  if (/\b(bilhoes|bilhao|billions?|bi|bn)\b/.test(t)) return 1e9;
  if (/\b(milhoes|milhao|millions?|mi|mm|millones)\b/.test(t)) return 1e6;
  if (/\b(mil|milhares|thousands?|k|miles)\b/.test(t)) return 1e3;
  return 1;
}

const APPROX = /(cerca de|aproximadamente|quase|em torno de|por volta de|mais de|menos de|perto de|about|around|nearly|almost|over|roughly|approximately|casi|alrededor de|~|≈)\s*$/i;

/** Números de um texto com a precisão com que foram escritos e a unidade ao redor. */
function readNumbers(text, lang) {
  const string = String(text ?? '');
  return [...findNumbers(string, lang), ...findWordNumbers(string, lang)].filter((n) => typeof n.value === 'number' && Number.isFinite(n.value) && !n.ordinal).map((n) => {
    const points = n.unit === 'p.p.';
    const scale = n.scale || 1;
    return {
      token: n.text, index: n.index, worded: Boolean(n.worded), unit: n.unit, value: n.value, decimals: n.decimals || 0, multiplier: scale,
      half: 0.5 * 10 ** -(n.decimals || 0) * scale,
      percent: n.type === 'percent' && !points, points,
      currency: n.type === 'currency' ? currencyOf(n.unit) || currencyOf(n.text) || '$' : '',
      digits: n.text.match(/\d[\d.,]*/)?.[0] || '',
      approx: APPROX.test(string.slice(Math.max(0, n.index - 26), n.index)),
    };
  });
}

const MONTH_WORD = '(?:janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|mayo|junio|julio|septiembre|octubre|noviembre|diciembre|jan|fev|feb|mar|abr|apr|mai|jun|jul|ago|aug|set|sep|sept|out|oct|nov|dez|dec|ene|dic)';
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const DATE_PATTERNS = [
  [new RegExp(`${B}\\d{4}-\\d{2}(?:-\\d{2})?${E}`, 'gu'), (m, lang) => timeKey(m[0], lang)],
  [new RegExp(`${B}\\d{1,2}[/.]\\d{1,2}[/.](?:\\d{4}|\\d{2})${E}`, 'gu'), (m, lang) => timeKey(m[0], lang)],
  [new RegExp(`${B}(\\d{1,2})(?:º|o|st|nd|rd|th)?\\s+(?:de\\s+)?(${MONTH_WORD})\\.?(?:(?:\\s+(?:de\\s+)?|/)(\\d{4}))?${E}`, 'giu'), (m, lang) => timeKey(`${m[1]} ${m[2]}${m[3] ? ` ${m[3]}` : ''}`, lang)],
  [new RegExp(`${B}(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?${E}`, 'giu'), (m, lang) => (Number(m[2]) <= 31 && base(lang) === 'en' ? timeKey(`${m[2]} ${m[1]}${m[3] ? ` ${m[3]}` : ''}`, lang) : null)],
  [new RegExp(`${B}(${MONTH_WORD})\\.?(?:\\s*[/-]\\s*|\\s+(?:de\\s+|of\\s+)?)(\\d{4}|\\d{2})${E}`, 'giu'), (m, lang) => timeKey(`${m[1]}/${m[2]}`, lang)],
  [new RegExp(`${B}\\d{1,2}/\\d{4}${E}`, 'gu'), (m, lang) => timeKey(m[0], lang)],
  [new RegExp(`${B}(?:[1-4]\\s?(?:º|o|ª)?\\s?(?:trimestre|tri|trim)\\.?|[1-4][TQ]|[QT][1-4])(?:\\s*(?:de\\s+|/|-)?\\s*(\\d{4}|\\d{2}))?${E}`, 'giu'), (m, lang) => timeKey(m[0].replace(/\s+/g, ' '), lang), 'quarter'],
  [new RegExp(`${B}(0?[1-9]|[12]\\d|3[01])/(0?[1-9]|1[0-2])${E}(?!/)`, 'gu'), (m, lang) => (/^en(-us)?$/i.test(lang) ? null : Number(m[2]) * 100 + Number(m[1]))],
];

function takeDates(text, lang) {
  let rest = text;
  const dates = [];
  for (const [pattern, read, quarter] of DATE_PATTERNS) {
    rest = rest.replace(pattern, (...args) => {
      const match = args[0];
      if (base(lang) === 'en' && /\bout$/i.test(match.trim())) return match; // "20 out of 48" não é outubro
      const key = read(args, lang);
      if (key === null || Number.isNaN(key)) return match;
      dates.push({ text: match.trim(), y: Math.floor(key / 10000), m: Math.floor(key / 100) % 100, d: key % 100, quarter: Boolean(quarter) });
      return ' '.repeat(match.length);
    });
  }
  return { rest, dates };
}

// "quinze de março" passa a "15 de março", para ser conferido como data.
function digitDates(text, lang) {
  let out = String(text ?? '');
  for (const n of findWordNumbers(out, lang).reverse()) {
    if (n.value >= 1 && n.value <= 31 && n.type === 'number' && new RegExp(`^\\s+de\\s+${MONTH_WORD}${E}`, 'iu').test(out.slice(n.index + n.text.length))) out = `${out.slice(0, n.index)}${n.value}${out.slice(n.index + n.text.length)}`;
  }
  return out;
}

// ---------------------------------------------------------------- contagens por extenso ("doze fornecedores")

const COUNT_SKIP = new Set(`de da do das dos del of the os as o a los las primeiros primeiras ultimos ultimas proximos proximas principais maiores menores novos novas grandes pequenos pequenas outros outras demais
mesmos mesmas unicos unicas diferentes grandes melhores piores first last next main largest biggest new other same different primeros ultimos proximos nuevos nuevas mayores`.split(/\s+/));
const COUNT_STOP = new Set(`e ou que em no na nos nas para por com sem ate se mas como quando onde y and or that in on at to for with from by if but when per ao aos entre sobre contra`.split(/\s+/));
// Palavras que organizam o texto: contam a própria exposição, não um fato do arquivo.
const ORGANIZERS = new Set(`ponto acao passo etapa item medida frente motivo risco mudanca conclusao achado parte grupo fator causa tema topico decisao bloco exemplo aspecto pilar eixo fase tipo forma linha iniciativa proposta
recomendacao alternativa opcao caminho lado modo point action step risk reason change part group factor cause topic decision example phase type way line recommendation option finding conclusion accion paso cambio motivo opcion`.split(/\s+/));
const TIME_NOUN = { dia: 'd', semana: 'w', mes: 'm', trimestre: 'q', semestre: 's', ano: 'y', hora: 'h', minuto: 'n', day: 'd', week: 'w', month: 'm', quarter: 'q', year: 'y', hour: 'h', minute: 'n' };
// "Doze meses" é um ano e "sete dias" é uma semana: jeito de dizer, não medida.
const TIME_IDIOM = new Set(['12m', '7d', '24h', '30d', '60n']);

/** O que está sendo contado: até três palavras depois do número, sem artigos nem adjetivos de ordem. */
function countedWords(after, lang) {
  const out = [];
  const segment = String(after).match(/^[^.,;:()!?/|\n]*/)[0];
  for (const m of segment.matchAll(/[\p{L}][\p{L}'’-]*/gu)) {
    const w = norm(m[0]);
    if (COUNT_SKIP.has(w)) continue;
    if (COUNT_STOP.has(w) || (!out.length && finiteVerb(m[0], lang) === 'yes' && !/s$/.test(w))) break;
    if (findWordNumbers(m[0], lang).length) continue;
    out.push(root(m[0]));
    if (out.length === 3) break;
  }
  return out;
}

/** O verbo da frase não identifica o que se conta: só o primeiro nome vale para a afirmação. */
const sameThing = (noun, words) => words.some((w) => w === noun || (noun.length > 5 && w.length > 5 && w.slice(0, 6) === noun.slice(0, 6) && Math.abs(w.length - noun.length) <= 2));

// Proporções ditas em palavras. `said` é o que o arquivo precisa dizer; `percent`, o valor equivalente.
const RATIOS = [
  { find: /(?<!\b(?:primeira|segunda|first|second|primera) )\b(metade|mitad|halved?|half (?:of|the)|by half)\b/, said: /\bmetade\b|\bmitad\b|\bhal(f|ve)/, percent: [50] },
  { find: /\b(dobr(?:o|a|am|ou|aram|ando|ar|ara)|duplic(?:ou|a|am|aram|ar|ado|ada|o)|doubled?|doubling|twice|doble)\b/, said: /\bdobr(?:o|a|am|ou|aram|ando|ar|ara)\b|\bduplic|\bdoubl|\btwice\b|\bdoble\b|\bduas vezes\b|\b2 ?x\b/, percent: [] },
  { find: /\b(tripl(?:o|ou|a|am|aram|ar|icou|ica|icaram|icar|ed|e|ing))\b/, said: /\btripl|\btres vezes\b|\bthree times\b|\b3 ?x\b/, percent: [] },
  { find: /\b((?:quadrupl|quintupl)\w*)\b/, said: /\bquadrupl|\bquintupl|\b(?:quatro|cinco|four|five) (?:vezes|times)\b|\b[45] ?x\b/, percent: [] },
  { find: /\b((?:um|dois|one|two|un|dos)[ -](?:tercos?|thirds?|tercios?))\b/, said: /\btercos?\b|\bthirds?\b|\btercios?\b/, percent: [100 / 3, 200 / 3] },
  { find: /\b((?:um|tres|a|three|un)[ -](?:quartos?|quarters?|cuartos?) (?:d[aeo]s?|of|del))\b/, said: /\bquartos? d|\bquarters? of|\bcuartos? d/, percent: [25, 75] },
];
const RATIO_ANY = new RegExp(RATIOS.slice(4).map((r) => r.find.source).join('|'), 'g');

const poolCache = new WeakMap();

/** Tudo o que os arquivos autorizam dizer: números, datas, palavras e texto corrido. */
export function sourcePool(sources) {
  const key = Array.isArray(sources) ? sources : [];
  if (poolCache.has(key)) return poolCache.get(key);
  const numbers = [];
  const scaled = []; // "R$ 56 mil" também se escreve 56 numa conta, junto de outros valores em mil
  const dates = new Map();
  const years = new Set();
  const texts = [];
  const names = [];
  const pairs = new Set(); // "duas das cinco" escrito no arquivo, seja qual for a palavra seguinte
  const shares = []; // os mesmos pares, com a frase em que estão
  const counts = []; // quantas coisas o arquivo conta ou lista, e de quê
  const addDate = (d) => {
    dates.set(`${d.y}-${d.m}-${d.d}`, d);
    if (d.y) years.add(d.y);
  };
  const addText = (text, lang, where) => {
    if (!text) return;
    texts.push(text);
    const plain = digitDates(text, lang);
    for (const d of takeDates(plain, lang).dates) addDate(d);
    const read = readNumbers(plain, lang);
    for (const [a, b] of partsOf(plain, read)) {
      pairs.add(`${a.value}/${b.value}`);
      shares.push({ part: a.value, whole: b.value, sentence: sentenceAt(plain, a.index) });
    }
    for (const n of read) {
      if (Number.isInteger(n.value) && !n.percent && !n.currency && !n.points) counts.push({ value: n.value, words: countedWords(`${n.worded ? '' : n.unit || ''} ${plain.slice(n.index + n.token.length)}`, lang) });
      numbers.push({ value: n.value, type: n.percent ? 'percent' : n.points ? 'points' : n.currency ? 'currency' : 'number', currency: n.currency, where });
      if (n.multiplier !== 1) scaled.push({ value: Math.abs(n.value / n.multiplier), multiplier: n.multiplier, currency: n.currency });
      if (/^\d{4}$/.test(n.digits) && n.value >= 1900 && n.value < 2100) years.add(n.value);
    }
  };
  for (const source of key) {
    const lang = source.lang || 'pt-BR';
    const stem = String(source.name || '').replace(/\.[a-z0-9]+$/i, '');
    names.push(source.name, stem, stem.replace(/[_-]+/g, ' ').trim());
    let near = []; // título e parágrafo logo acima dão nome ao que a lista ou a tabela enumera
    for (const block of source.blocks || []) {
      const lead = String(block.text || '');
      if (block.type === 'heading') near = lead.split(/[^\p{L}'’-]+/u).filter(Boolean).map(root);
      if (list(block.items).length) counts.push({ value: block.items.length, words: near, listed: true });
      if (block.table) {
        const rows = block.table.rows.filter((r) => !isTotalRow(block.table, r));
        const monthly = block.table.columns.some((_, i) => isTimeColumn(block.table, i, lang));
        counts.push({ value: rows.length, time: monthly, words: [...near, ...String(block.table.name || '').split(/[^\p{L}]+/u).filter(Boolean).map(root)], listed: true });
        block.table.columns.forEach((c, i) => {
          const time = isTimeColumn(block.table, i, lang);
          if (isNumericColumn(c) && !time) return;
          const distinct = new Set(rows.map((r) => norm(cellText(r[i]))).filter(Boolean)).size;
          // "Duas falhas de disco": duas linhas com a mesma causa.
          if (distinct > 1 && distinct < rows.length && distinct <= 60) {
            const groups = new Map();
            for (const r of rows) { const text = cellText(r[i]); if (text) groups.set(norm(text), [...(groups.get(norm(text)) || []), text]); }
            for (const [text, same] of groups) if (same.length > 1) counts.push({ value: same.length, words: text.split(/[^\p{L}]+/u).filter(Boolean).map(root), listed: true });
          }
          if (distinct) counts.push({ value: distinct, words: String(c.name).split(/[^\p{L}]+/u).filter(Boolean).map(root), table: true, time });
        });
      }
      if (/:\s*$/.test(lead)) near = [...near, ...lead.split(/[^\p{L}'’-]+/u).filter(Boolean).map(root)];
      if (block.loc) names.push(block.loc, ...String(block.loc).split('!').filter((p) => p.length > 2));
      addText(block.text, lang, block.id);
      for (const item of block.items || []) addText(typeof item === 'string' ? item : item?.text, lang, block.id);
      const table = block.table;
      if (!table) continue;
      texts.push(table.name || '');
      const info = table.columns.map((c) => ({ ...c, currency: currencyOf(c.unit) || currencyOf(c.name), multiplier: unitMultiplier(`${c.unit || ''} ${String(c.name).match(/[([].*[)\]]/)?.[0] || ''}`) }));
      for (const c of table.columns) addText(c.name, lang, block.id);
      const addValue = (value, type, currency, multiplier, needs, plain = false, label = '') => {
        numbers.push({ value, type, currency, needs, plain, label, where: block.id });
        if (multiplier !== 1) {
          numbers.push({ value: value * multiplier, type, currency, needs, label, where: block.id });
          if (!needs && type !== 'percent') scaled.push({ value: Math.abs(value), multiplier, currency });
        }
      };
      for (const row of table.rows) {
        row.forEach((cell, i) => {
          const c = info[i];
          if (!c) return;
          if (typeof cell?.value === 'number') {
            addValue(cell.value, c.type, c.currency, c.multiplier, undefined, c.type === 'number' && !c.unit);
            if (Number.isInteger(cell.value) && cell.value >= 1900 && cell.value < 2100) years.add(cell.value);
            texts.push(cellText(cell));
          } else {
            addText(cellText(cell), lang, block.id);
            if (typeof cell?.value === 'string' && cell.value !== cell.text) addText(cell.value, lang, block.id);
          }
        });
      }
      for (const fact of tableFacts(table, lang)) {
        const c = info.find((x) => fact.unit && (x.unit === fact.unit || String(x.name).includes(fact.unit)));
        addValue(fact.value, fact.type, currencyOf(fact.unit), fact.type === 'percent' || !c ? 1 : c.multiplier, fact.needs, false, fact.rank < 8 ? fact.label : '');
      }
    }
  }
  numbers.sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  const text = norm(texts.join(' \n ')).replace(/[“”«»"]/g, '"');
  const pool = {
    counts, pairs, shares, numbers, scaled, dates: [...dates.values()], years, text, words: new Set(text.match(/[a-z0-9]+/g) || []),
    names: [...new Set(names.filter((n) => n && String(n).length > 1))].sort((a, b) => b.length - a.length),
  };
  poolCache.set(key, pool);
  return pool;
}

/** O nome está escrito nos arquivos (ou no texto extra dado), como palavra inteira. */
export function writtenIn(name, sources, extra = '') {
  const flat = (text) => ` ${unaccent(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  return flat(name).trim() !== '' && flat(`${sourcePool(sources).text} . ${extra}`).includes(flat(name));
}

/** A frase em que está a posição dada. */
function sentenceAt(text, index) {
  const start = Math.max(...['. ', '! ', '? ', '; ', '\n'].map((mark) => text.lastIndexOf(mark, index)));
  const size = text.slice(index).search(/[.!?;](?:\s|$)|\n/);
  return text.slice(start + 1, size < 0 ? undefined : index + size);
}

/**
 * "Nove dos doze meses" que o arquivo não traz: barra se ele diz outra parte do mesmo todo sobre o mesmo assunto; senão, avisa,
 * porque a parte pode ter sido contada numa tabela. "10 dos 12" passa quando o arquivo diz "2 dos 12": é o restante.
 */
function judgeShare(part, whole, sentence, { pool, userText, local }) {
  if (pool.pairs.has(`${part.value}/${whole.value}`) || local.some((x) => x.registered && x.value === part.value)) return null;
  if (userText.includes(norm(`${part.token}`)) && userText.includes(norm(`${whole.token}`))) return null;
  const same = pool.shares.filter((s) => s.whole === whole.value && sharedWords(s.sentence, sentence) >= 2);
  // O restante só faz sentido com outra afirmação ("acima", e não "abaixo"): com as mesmas palavras, a parte está trocada.
  const claims = (s) => (norm(sentence).match(/[a-z]{4,}/g) || []).every((w) => EMPTY_WORDS.has(w) || findWordNumbers(w, 'pt-BR').length || norm(s.sentence).includes(w.slice(0, 4)));
  if (same.some((s) => s.whole - s.part === part.value && !claims(s))) return 'warn';
  return same.length ? 'block' : 'warn';
}

/** Os pares "N das M" de um texto. */
function partsOf(text, numbers) {
  const sorted = [...numbers].sort((a, b) => a.index - b.index);
  return sorted.slice(1).map((b, i) => [sorted[i], b]).filter(([a, b]) => /^\s+(?:d[aeo]s?|out of(?: the)?|of(?: the)?|de l[ao]s)\s+$/i.test(text.slice(a.index + a.token.length, b.index)));
}

function lowerBound(numbers, target) {
  let low = 0;
  let high = numbers.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (Math.abs(numbers[middle].value) < target) low = middle + 1; else high = middle;
  }
  return low;
}

function tolerance(n) {
  const size = Math.abs(n.value);
  if (n.approx) return Math.max(n.half, size * 0.05);
  const bare = !n.percent && !n.currency && !n.points && n.multiplier === 1;
  // "5" sem unidade é contagem: 4,6 não a comprova.
  if (bare && n.decimals === 0 && size < 10) return 1e-9;
  return n.half * (1 + 1e-9) + size * 1e-12;
}

function compatible(n, entry) {
  if (n.percent) return entry.type === 'percent';
  if (n.currency) return entry.type === 'currency' && sameCurrency(n.currency, entry.currency);
  return true;
}

/** 'ok' | 'unnamed' (é um valor calculado da tabela, e o texto não cita de quê; `n.near` diz) | 'coarse' (só casa por arredondamento grosso) | 'unit' (o valor existe, com outra unidade) | 'other' (porcentagem cujo valor só existe como outra medida) | null */
function matchNumber(n, numbers, context) {
  const size = Math.abs(n.value);
  const tol = tolerance(n);
  let weak = null;
  let near = '';
  let coarse = false;
  for (let i = lowerBound(numbers, size - tol); i < numbers.length && Math.abs(numbers[i].value) <= size + tol; i++) {
    const entry = numbers[i];
    if (entry.needs && !entry.needs(context)) {
      if (entry.label && compatible(n, entry)) near = entry.label;
      continue;
    }
    if (compatible(n, entry)) {
      // "5 milhões" para 4,7 milhões casa pelo arredondamento, mas muda o tamanho do número.
      if (n.multiplier === 1 || n.approx || Math.abs(Math.abs(entry.value) - size) <= Math.abs(entry.value) * 0.05) return 'ok';
      coarse = true;
      continue;
    }
    // Coluna de números sem unidade pode ser de porcentagem; "30 dias" não comprova "30%".
    weak = n.percent && !entry.plain && weak !== 'unit' ? 'other' : 'unit';
  }
  if (n.percent) {
    // Participações guardadas como fração (0,38) em coluna sem formato de porcentagem.
    for (let i = lowerBound(numbers, (size - tol) / 100); i < numbers.length && Math.abs(numbers[i].value) <= (size + tol) / 100; i++) {
      if (numbers[i].type === 'number' && !numbers[i].needs && size <= 150 && !Number.isInteger(numbers[i].value)) return 'ok';
    }
  }
  if (near) n.near = near;
  return coarse ? 'coarse' : weak === 'unit' ? weak : near ? 'unnamed' : weak;
}

function matchDate(d, pool) {
  if (pool.dates.some((s) => (!d.y || s.y === d.y) && (!d.m || s.m === d.m || (d.quarter && Math.ceil(s.m / 3) === d.m / 3)) && (!d.d || s.d === d.d))) return true;
  // Tabela só com "jan, fev" e o ano escrito em outro lugar do arquivo.
  return Boolean(d.y) && !d.d && pool.years.has(d.y) && pool.dates.some((s) => !s.y && (s.m === d.m || (d.quarter && Math.ceil(s.m / 3) === d.m / 3)));
}

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blank = (m) => ' '.repeat(m.length);
/** Minúsculas sem acento, com o mesmo comprimento do original. */
const unaccent = (text) => [...String(text)].map((c) => { const plain = c.normalize('NFD')[0].toLowerCase(); return plain.length === c.length ? plain : c; }).join('');
const LABELLED_NUMBER = new RegExp(`${B}(?:slides?|p[áa]ginas?|p[áa]gs?\\.?|pp?\\.|pages?|abas?|etapas?|fases?|passos?|parte|item|figura|tabela|gr[áa]fico|quadro|anexo|ap[êe]ndice|cap[íi]tulo|se[çc][ãa]o|step|phase|part|section|figure|table|appendix)\\s*(?:n[ºo.]\\s*)?\\d+(?:\\.\\d+)*(?:\\s*[-–]\\s*\\d+)?${E}(?!\\s*%)`, 'giu');

/** Apaga o que tem dígito mas não é afirmação numérica: numeração, ordinais, locais do arquivo. */
function maskNonClaims(text, pool) {
  let t = String(text);
  for (const name of pool.names) if (/\d/.test(name) && t.toLowerCase().includes(String(name).toLowerCase())) t = t.replace(new RegExp(String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => ' '.repeat(m.length));
  return t
    .replace(/\b[A-Z]\d+\.b\d+\b/g, blank)
    .replace(/\b[A-Z]{1,3}\d+:[A-Z]{1,3}\d+\b/g, blank)
    .replace(/^\s*\(?\d{1,2}[.)]\s/gm, blank)
    .replace(/\(\s*\d+\s*(?:\/|de|of)\s*\d+\s*\)/g, blank)
    .replace(LABELLED_NUMBER, blank);
}
const maskOrdinals = (text) => text.replace(/\d+\s?[ºª](?![\p{L}\p{N}])|\d+°(?!\s?[CF]\b)|\b\d+(?:st|nd|rd|th)\b/gu, blank);

// Texto visível e notas de um slide, com o nome do campo para a mensagem.
export function slideTexts(slide, lang = 'pt-BR') {
  const out = [];
  const add = (field, text, body = true) => {
    if (text !== undefined && text !== null && String(text).trim()) out.push({ field, text: String(text), body });
  };
  // Na tela o rótulo do indicador começa linha própria: "Aluguel" ali é começo de frase, não nome.
  const kpi = (k) => { if (`${k?.value ?? ''}${k?.label ?? ''}`.trim()) out.push({ field: 'indicador', text: `${k?.value ?? ''} ${k?.label ?? ''}`, lines: `${k?.value ?? ''}\n${k?.label ?? ''}`, body: true }); };
  add('título', slide.title, false);
  add('chapéu', slide.kicker, false);
  for (const b of list(slide.bullets)) add('tópico', b);
  for (const b of list(slide.blocks)) { add('bloco', b?.label); add('bloco', b?.text); }
  for (const b of list(slide.steps)) { add('etapa', b?.label); add('etapa', b?.text); }
  for (const c of list(slide.columns)) { add('coluna', c?.title); for (const i of list(c?.items)) add('coluna', i); }
  for (const k of list(slide.kpis)) { kpi(k); add('indicador', k?.context); }
  // A conta desenhada põe na tela o significado de cada linha.
  for (const l of (slide.visual?.form === 'conta' && slideCalc(slide, lang)) || []) add('conta', l.meaning);
  add('conclusão do slide', slide.takeaway);
  add('próximo passo', slide.nextStep);
  add('anotação do gráfico', slide.chart?.annotation);
  if (slide.table && !slide.table.tableRef) {
    for (const h of list(slide.table.header)) add('tabela', h);
    for (const r of list(slide.table.rows)) for (const c of list(r)) add('tabela', c);
  }
  add('notas', slide.notes, false);
  return out;
}

export function bodyWords(slide) {
  const texts = [
    ...list(slide.bullets), ...list(slide.blocks).flatMap((b) => [b?.label, b?.text]), ...list(slide.steps).flatMap((b) => [b?.label, b?.text]),
    ...list(slide.columns).flatMap((c) => [c?.title, ...list(c?.items)]), ...list(slide.kpis).flatMap((k) => [k?.value, k?.label, k?.context]),
    slide.takeaway, slide.nextStep,
  ];
  return texts.reduce((total, t) => total + wordCount(t), 0);
}

function safely(work) {
  try { return { value: work() }; } catch (error) { return { error: error.message || String(error) }; }
}

const KNOWN_WORDS = new Set(`fonte fontes slide slides realizado previsto outros others total anexo pdf excel word powerpoint nota notas source sources
janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro segunda terca quarta quinta sexta sabado domingo
january february march april may june july august september october november december monday tuesday wednesday thursday friday i`.split(/\s+/));

/** Nomes próprios e siglas que não aparecem em nenhum arquivo. Aproximado: por isso só avisa. */
function unknownNames(text, words) {
  const out = [];
  const pattern = /(?<![\p{N}])[\p{L}][\p{L}\p{N}&'’-]*/gu;
  for (const match of text.matchAll(pattern)) {
    const word = match[0];
    if (!/^\p{Lu}/u.test(word) || word.length < 2 || /^[IVXLC]+$/.test(word)) continue;
    const before = text.slice(0, match.index).trimEnd();
    const starts = !before || /\n\s*$/.test(text.slice(0, match.index)) || /[.!?:;•\-–—“"(«|/]$/.test(before);
    const acronym = /^\p{Lu}{2,}s?$/u.test(word);
    if (starts && !acronym) continue;
    const parts = norm(word).match(/[a-z0-9]+/g) || [];
    if (parts.every((p) => words.has(p) || KNOWN_WORDS.has(p) || words.has(p.replace(/s$/, '')))) continue;
    out.push(word);
  }
  return out;
}

// "Realizado" e "previsto" ligam frases do mesmo assunto; "projeto" e "relatório" estão em toda parte.
const EMPTY_WORDS = new Set(['para', 'pelo', 'pela', 'como', 'mais', 'menos', 'esta', 'este', 'isso', 'essa', 'esse', 'foram', 'sobre', 'entre', 'quando', 'porque', 'ainda', 'cada', 'todo', 'toda', 'todos', 'todas', 'with', 'from', 'that', 'this', 'have', 'were', 'document', 'documento', 'relatorio', 'projeto', 'ponto', 'pontos', 'trata']);

/** O texto retoma o título: repete uma palavra de conteúdo ou começa apontando para ele ("isso", "com isso", "a queda"). */
export function relates(title, text) {
  const significant = (t) => (norm(t).match(/[a-z]{4,}/g) || []).filter((w) => !EMPTY_WORDS.has(w)).map((w) => root(w).slice(0, 5));
  const known = new Set(significant(title));
  return !known.size || /^(com |por |alem d)?(isso|isto|esse|essa|este|esta|ele|ela|eles|elas|disso|this|that|it|they)\b/.test(norm(text)) || significant(text).some((w) => known.has(w));
}

// Começo de frase que depende da anterior: solta, não se entende.
export const LEANS_ON_CONTEXT = /^(isso|isto|d?esses?|d?essas?|este|esta|estes|estas|ele|ela|eles|elas|alem disso|porem|contudo|entretanto|assim|portanto|tambem|ja |mas |e |ou |nesse|nessa|neste|nesta|por isso|com isso|this|that|these|those|it |they |however|also|therefore|moreover|esto|eso|ademas|sin embargo)/;
// "esses dois contratos", "os fornecedores abaixo": fora do parágrafo, ninguém sabe quais são.
export const POINTS_ELSEWHERE = /\b(d?esses?|d?essas?|n?esses?|n?essas?|d?aqueles?|d?aquelas?|a seguir|seguintes?|abaixo (sao|estao|e)|acima (sao|estao)|these|those|following|esos|esas)\b/;

// Título de seção em forma de pergunta indireta: "O que propomos", "Como medimos", "Onde está o desperdício".
const ASKS = /^(o que|como|por ?que|quem|onde|quando|quanto|quantos|quantas|qual|quais|what|how|why|who|where|when|which|que|quien(es)?|donde|cuando|cuanto|cual(es)?)\b/;
/** A frase só nomeia uma pergunta e não a responde. "O que mais pesa é o frete" e "Quando o frete sobe, a margem cai" têm outra oração, que afirma. */
export function isQuestion(text, lang) {
  const plain = norm(text);
  if (/\?$/.test(plain)) return true;
  if (!ASKS.test(plain) || /,/.test(plain)) return false;
  return (String(text).match(/[\p{L}’'-]+/gu) || []).slice(1).filter((w) => finiteVerb(w, lang) === 'yes').length < 2;
}

/** Título-modelo: diz que há conteúdo, não o que ele afirma. "O documento aponta três riscos" fica de fora, porque conta. */
const TEMPLATE_TITLE = /^(o (documento|material) (traz \S+ pontos|lista os pontos|trata d|explica (o que|como|por ?que|quem|onde|quando|quanto|qual))|a tabela mostra|the table shows|la tabla muestra|the document explains|el documento explica|o essencial cabe em|os arquivos sustentam|the document (makes \S+ points|lists the points|covers )|the essentials fit in|the files support|el documento (muestra (\S+|los) puntos|trata de)|lo esencial esta en|los archivos permiten)/;
export const isTemplateTitle = (title) => TEMPLATE_TITLE.test(norm(title));

/**
 * Frases dos trechos citados que serviriam de título no lugar de um título-modelo. Em slide de conteúdo, frase com número;
 * em sumário e fecho, frase que ainda não apareceu e que os itens do slide sustentam. As regras (plan.js) usam a mesma lista.
 */
export function betterTitles(slide, deck, sources) {
  const lang = deck.lang;
  const wide = ['summary', 'closing'].includes(slide.type);
  const body = slideTexts(slide).filter((t) => t.body).map((t) => t.text);
  const shown = readNumbers(body.join(' \n '), lang);
  const used = new Set([...list(deck.slides).map((s) => norm(s.title)), ...(wide ? body.map((b) => norm(b).replace(/[.!?]+$/, '')) : [])]);
  return list(slide.refs).flatMap((ref) => String(findBlock(ref, sources)?.block.text ?? '').split(/(?<=[.!?])\s+(?=\p{Lu})/u)).map((x) => x.trim().replace(/[.!?]+$/, '')).filter((text) => {
    const plain = norm(text);
    const words = wordCount(text);
    if (words < 4 || words > TITLE_WORDS || /[:;]$/.test(text) || used.has(plain) || LEANS_ON_CONTEXT.test(plain) || POINTS_ELSEWHERE.test(plain) || finiteVerb(text, lang) !== 'yes') return false;
    const numbers = readNumbers(text, lang);
    if (!wide) return numbers.length > 0;
    return !takeDates(text, lang).dates.length && body.some((b) => sharedWords(text, b) >= 2) && numbers.every((n) => shown.some((s) => Math.abs(s.value - n.value) <= tolerance(n)));
  });
}

/** "O documento aponta uma pendência", com um item tirado da seção Pendências: o título conta o que está na tela. */
function countsOne(title, slide, sources) {
  const noun = norm(title).match(/\b(?:aponta|traz|propoe|shows|muestra) (?:um|uma|one|un|una) (?:open )?([a-z]+)$/)?.[1];
  if (!noun) return false;
  return list(slide.refs).some((ref) => {
    const { source, block } = findBlock(ref, sources) || {};
    if (!source) return false;
    const heading = source.blocks.slice(0, source.blocks.indexOf(block)).reverse().find((b) => b.type === 'heading');
    return sameThing(root(noun), norm(heading?.text || '').match(/[a-z]+/g)?.map(root) || []);
  });
}

const contentRoots = (text) => new Set((norm(text).match(/[a-z]{4,}/g) || []).filter((w) => !EMPTY_WORDS.has(w)).map((w) => root(w).slice(0, 5)));
/** Quantas palavras de conteúdo os dois textos têm em comum. */
export const sharedWords = (a, b) => { const known = contentRoots(b); return [...contentRoots(a)].filter((w) => known.has(w)).length; };

/** O trecho está na tela: os números dele e a maior parte das palavras aparecem no título ou no corpo. */
export function isShown(text, slide) {
  const screen = norm(slideTexts(slide).filter((t) => t.body || t.field === 'título').map((t) => t.text).join(' \n '));
  const digits = norm(text).match(/\d[\d.,/]*\d|\d/g) || [];
  if (digits.some((d) => !screen.includes(d))) return false;
  const words = new Set(norm(text).match(/[a-z]{4,}/g) || []);
  const known = new Set(screen.match(/[a-z]{4,}/g) || []);
  return [...words].filter((w) => known.has(w)).length >= words.size * 0.7;
}

/** O título anuncia uma lista do arquivo ("três mudanças", com três itens logo abaixo): devolve os itens dela. */
export function announcedList(title, sources, lang) {
  const said = readNumbers(title, lang).filter((n) => n.worded && n.value > 1 && n.value <= 12);
  const plain = norm(title).replace(/\s*\(\d+ (de|of) \d+\)$/, '');
  for (const { block, next, heading } of list(sources).flatMap((s) => {
    let title_ = '';
    return list(s.blocks).map((b, i) => { if (b.type === 'heading') title_ = b.text || ''; return { block: b, next: s.blocks[i + 1], heading: title_ }; });
  })) {
    const items = list((block.type === 'list' ? block : next)?.items).map((x) => (typeof x === 'string' ? x : x?.text || ''));
    if (items.length < 2) continue;
    const lead = String(block.text || '').split(/(?<=[.!?])\s+/).pop();
    const byLead = block.type !== 'list' && /:\s*$/.test(lead);
    for (const n of said) {
      if (n.value !== items.length) continue;
      const [noun] = countedWords(title.slice(n.index + n.token.length), lang);
      if (!noun) continue;
      const from = byLead ? norm(lead) : block.type === 'list' ? norm(heading) : '';
      if (from && sameThing(noun, from.match(/[a-z]+/g)?.map(root) || []) && (!byLead || plain.split(' ').filter((w) => from.includes(w)).length >= plain.split(' ').length * 0.7)) return items;
    }
  }
  return null;
}

/** Título de síntese ("Três condições...") cobre os blocos pelo número; frase copiada do arquivo precisa reaparecer, com a data, em um deles. */
function coversBlocks(title, cards, { lang, pool }) {
  const { rest, dates } = takeDates(title, lang);
  if (dates.length) return dates.every((d) => cards.some((c) => takeDates(c, lang).dates.some((o) => (!d.y || !o.y || o.y === d.y) && o.m === d.m && o.d === d.d)));
  // Número comum já é cobrado pela regra do número do título.
  const numbers = readNumbers(rest, lang);
  if (numbers.length) return true;
  if (pool.text.includes(norm(title).replace(/[.!?]+$/, ''))) {
    const roots = (t) => [...new Set((norm(t).match(/[a-z]{4,}/g) || []).filter((w) => !EMPTY_WORDS.has(w)).map((w) => root(w).slice(0, 4)))]; // "sugere" e "sugestões"
    const wanted = roots(title);
    return cards.some((c) => { const found = roots(c); return wanted.filter((w) => found.includes(w)).length * 2 >= wanted.length; });
  }
  return cards.some((c) => relates(title, c));
}

// ================================================================ checagem

const quote = (text, max = 70) => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return `"${t.length > max ? `${t.slice(0, max - 1)}…` : t}"`;
};

export function checkDeck(deck, sources, scenes, opts = {}) {
  const out = [];
  const seen = new Set();
  const report = (rule, level, slideId, msg, kind) => {
    const key = `${rule}|${slideId}|${msg}`;
    if (!seen.has(key)) { seen.add(key); out.push({ rule, level, slideId: slideId ?? null, msg, ...(kind ? { kind } : {}) }); }
  };
  const slides = list(deck?.slides);
  if (!slides.length) {
    report('R25', 'block', null, 'A apresentação não tem slides. Gere a história de novo ou acrescente um slide.');
    return out;
  }
  const mode = modeOf(deck, opts);
  const limits = LIMITS[mode];
  const pool = sourcePool(sources);
  const lang = deck.lang || opts.lang || sources?.[0]?.lang || 'pt-BR';
  const context = { deck, sources: sources || [], opts, mode, limits, pool, lang, report, echoed: [] };

  checkStory(slides, context);
  checkSameName(slides, context);
  checkClosingRepeats(slides, context);
  for (const slide of slides) checkSlide(slide, context);
  if (context.echoed.length) {
    // Um aviso só, com todos os slides: a correção é a mesma.
    const at = context.echoed.map((id) => slides.findIndex((s) => s.id === id) + 1);
    report('R9', 'warn', context.echoed[0], `As notas ${at.length > 1 ? `dos slides ${at.slice(0, -1).join(', ')} e ${at[at.length - 1]} ` : ''}repetem o que está na tela. Deixe na tela os termos-chave e nas notas a explicação.`);
  }
  if (scenes?.length) checkScenes(scenes, slides, context);

  if (!deck.lang) report('R25', 'block', null, 'O idioma da apresentação não foi definido. Escolha o idioma para que o leitor de tela leia certo.');
  for (const gap of list(deck.gaps)) report('R20', 'report', null, `Lacuna: ${gap}`, 'gap');
  for (const moved of list(deck.moved)) report('R9', 'report', null, `Fora do fluxo principal: ${moved}`);
  for (const source of sources || []) {
    // A dúvida de leitura da coluna já sai abaixo, com o lugar dela.
    const doubts = list(source.blocks).flatMap((b) => (b.table?.columns || []).map((c) => c.ambiguous).filter(Boolean));
    for (const warning of list(source.warnings)) if (!doubts.some((d) => warning.endsWith(d))) report('R23', 'warn', null, `${source.name}: ${warning}`);
    for (const block of list(source.blocks)) {
      for (const column of block.table?.columns || []) {
        if (column.ambiguous) report('R22', 'warn', null, `${source.name}, ${block.loc}: a coluna "${column.name}" admite mais de uma leitura (${String(column.ambiguous).replace(/\.$/, '')}). Confira se os valores foram lidos como você espera.`);
      }
    }
  }
  const order = { block: 0, warn: 1, report: 2 };
  return out.map((f, i) => [f, i]).sort((a, b) => order[a[0].level] - order[b[0].level] || a[1] - b[1]).map(([f]) => f);
}

/**
 * O rascunho sem IA marca o título copiado do arquivo (`verbatim`). A marca só vale se o texto estiver mesmo lá: frase dentro de um
 * trecho citado pelo slide, ou título de seção, de tabela, de arquivo ou do documento. Título editado perde o efeito.
 */
function quotesSource(slide, { sources, deck }) {
  if (!slide.verbatim) return '';
  const plain = (text) => norm(text).replace(/[.:]+$/, '');
  const title = plain(slide.title);
  if (slide.verbatim === 'sentence') return list(slide.refs).some((ref) => plain(findBlock(ref, sources)?.block.text).includes(title)) ? 'sentence' : '';
  const bare = plain(String(slide.title).replace(/(\s*\([^()]*\))+$/, ''));
  if (slide.type === 'summary' && /^(resumo|summary|resumen)$/.test(bare)) return 'heading';
  const names = [deck.title, ...sources.flatMap((s) => [s.name, ...list(s.blocks).flatMap((b) => [b.type === 'heading' || /:\s*$/.test(b.text || '') ? b.text : '', b.table?.name, String(b.loc || '').match(/^aba (.+)![^!]*$/)?.[1]])])];
  return names.some((n) => n && [plain(n), plain(n).replace(/^(\d+(\.\d+)*[.)]?|[ivx]+[.)]|[a-z]\))\s+/, '')].some((x) => x === title || x === bare)) ? 'heading' : '';
}

const PART = /\s*\((\d+) (?:de|of) (\d+)\)$/;

function checkStory(slides, { mode, report, opts, pool }) {
  const titles = new Map();
  const alike = new Map(); // primeiro slide parecido => os que o repetem
  const position = new Map(slides.map((s, i) => [s, i + 1]));
  for (const slide of slides) {
    const t = norm(slide.title).replace(/[^\p{L}\p{N} ]/gu, '');
    if (!t) continue;
    if (titles.has(t)) report('R2', 'block', slide.id, `Os slides ${position.get(titles.get(t))} e ${position.get(slide)} têm o mesmo título. Junte os dois ou diga em cada título o que só ele mostra.`);
    else {
      const words = new Set(t.split(' ').filter((w) => w.length > 3));
      for (const [other, otherSlide] of titles) {
        const otherWords = new Set(other.split(' ').filter((w) => w.length > 3));
        const shared = [...words].filter((w) => otherWords.has(w)).length;
        const union = new Set([...words, ...otherWords]).size;
        // Partes numeradas da mesma lista ("1 de 2") repetem o título de propósito.
        const parts = PART.test(slide.title) && PART.test(otherSlide.title);
        if (!parts && union >= 4 && shared / union >= 0.8 && isContent(slide) && isContent(otherSlide)) {
          const first = [...alike].find(([head, rest]) => head === otherSlide || rest.includes(otherSlide))?.[0] || otherSlide;
          alike.set(first, [...(alike.get(first) || []), slide]);
          break;
        }
      }
      titles.set(t, slide);
    }
  }

  for (const [first, rest] of alike) {
    const numbers = [first, ...rest].map((s) => position.get(s));
    report('R2', 'warn', rest[0].id, `Os títulos dos slides ${numbers.slice(0, -1).join(', ')} e ${numbers[numbers.length - 1]} dizem quase a mesma coisa. Veja se ${rest.length > 1 ? 'algum deles' : 'um deles'} sobra.`);
  }

  if (slides[0].type !== 'cover') report('R6', 'warn', slides[0].id, 'A apresentação não começa por uma capa. Acrescente a capa com título e data.');
  if (slides.length > 1 && TOPIC_TITLE_TYPES.has(slides[1].type) && TOPIC_TITLE_TYPES.has(slides[2]?.type)) {
    report('R6', 'warn', slides[2].id, 'O motivo para se importar demora a aparecer. Traga a resposta principal para o segundo slide.');
  }
  const summary = slides.find((s) => s.type === 'summary');
  if (mode === 'read' && slides.length >= 8 && slides[1]?.type !== 'summary') {
    report('R6', 'warn', slides[1]?.id, 'Documento com 8 ou mais slides pede um sumário executivo logo após a capa. Acrescente-o com 3 a 5 frases.');
  }
  if (summary && mode === 'read') {
    const count = list(summary.bullets).length || list(summary.blocks).length;
    if (count && (count < 3 || count > 5)) report('R6', 'warn', summary.id, `O sumário executivo tem ${count} ${count === 1 ? 'frase' : 'frases'}. Deixe de 3 a 5.`);
  }
  for (const agenda of slides.filter((s) => s.type === 'agenda')) {
    const count = list(agenda.bullets).length || list(agenda.blocks).length || list(agenda.steps).length;
    if (count && (count < 2 || count > 4)) report('R6', 'warn', agenda.id, `A agenda lista ${count} ${count === 1 ? 'parte' : 'partes'}. Deixe de 2 a 4 partes principais ou remova a agenda.`);
  }
  const thanks = slides.filter((s) => /^(muito )?(obrigad[oa]|gracias|thank you|thanks|perguntas|duvidas|questions)\b/.test(norm(s.title)));
  if (!opts.thanks) for (const s of thanks) report('R6', 'warn', s.id, 'O slide de agradecimento ocupa a tela durante as perguntas. Termine com as conclusões e o próximo passo, ou ligue a opção de agradecimento.');
  const main = slides.filter((s) => s.type !== 'appendix' && !thanks.includes(s));
  const last = main[main.length - 1];
  if (main.length > 2 && last?.type !== 'closing') report('R6', 'warn', last?.id, 'O último slide não traz conclusões. Feche com até 3 conclusões e o próximo passo que o arquivo contiver.');
  for (const closing of slides.filter((s) => s.type === 'closing')) {
    const count = list(closing.bullets).length + list(closing.blocks).length;
    if (count > 3) report('R6', 'warn', closing.id, `O fecho traz ${count} conclusões. Fique com as 3 que importam para a decisão.`);
    if (closing.nextStep) {
      const words = (norm(closing.nextStep).match(/[a-z]{5,}/g) || []);
      const known = words.filter((w) => pool.words.has(w)).length;
      if (words.length >= 3 && known / words.length < 0.5) report('R20', 'warn', closing.id, `O próximo passo ${quote(closing.nextStep)} quase não usa palavras dos arquivos. Confirme que ele está lá ou retire-o.`);
    }
  }
}

function checkSlide(slide, ctx) {
  const { mode, limits, report, lang, sources, pool } = ctx;
  const id = slide.id;
  const content = isContent(slide);
  const title = String(slide.title ?? '').trim();
  const chart = slide.chart ? safely(() => resolveChart(slide.chart, sources, lang)) : null;
  const table = slide.table ? safely(() => resolveTable(slide.table, sources, lang)) : null;

  // R25 e R3/R4: título
  if (!title) report('R25', 'block', id, 'O slide está sem título. Escreva a frase que ele prova.');
  else {
    const words = wordCount(title);
    if (words > TITLE_WORDS) report('R4', 'warn', id, `O título tem ${words} palavras e o alvo é ${TITLE_WORDS}. Corte o que o corpo já mostra.`);
    if (content) {
      const verb = finiteVerb(title, lang);
      // Título de seção copiado do arquivo é honesto e fraco: avisa. Conferido no arquivo; qualquer outro assunto como título bloqueia.
      if (verb === 'no') report('R3', quotesSource(slide, ctx) === 'heading' ? 'warn' : 'block', id, `O título ${quote(title)} é um assunto, não uma afirmação. Escreva uma frase com verbo, dizendo o que se conclui do slide.`);
      else if (isQuestion(title, lang)) report('R3', 'warn', id, `O título ${quote(title)} só faz a pergunta. Escreva a resposta que o slide prova.`);
      else if (isTemplateTitle(title)) {
        const [better] = betterTitles(slide, ctx.deck, sources);
        // Sumário e fecho podem só contar o que reúnem; slide de conteúdo precisa afirmar.
        if (better) report('R3', 'warn', id, `O título ${quote(title)} só anuncia o assunto. O trecho citado afirma algo que serve de título: ${quote(better, 110)}.`);
        else if (!['summary', 'closing'].includes(slide.type)) report('R3', 'warn', id, `O título ${quote(title)} só anuncia o assunto. Escreva o que se conclui do slide.`);
      }
      else if (verb === 'unsure') report('R3', 'warn', id, `Não achei um verbo conjugado no título ${quote(title)}. Se ele não afirma nada, reescreva como frase completa.`);
    }
  }
  const placeholder = /lorem ipsum|clique para (adicionar|editar)|click to (add|edit)|\[\s*(inserir|preencher|insert|nome|name|data|date|valor|value|x+)\b[^\]]*\]|\bx{2,}\s?%|\btbd\b|\{\{.*?\}\}/i;
  for (const { field, text } of slideTexts(slide)) {
    if (placeholder.test(text)) report('R25', 'block', id, `Sobrou texto de preenchimento em "${field}": ${quote(text, 50)}. Complete ou apague.`);
  }

  // R7, R8: densidade
  if (slide.type !== 'appendix' && slide.type !== 'cover') {
    const words = bodyWords(slide);
    if (words > limits.wordsBlock) report('R7', 'block', id, `O corpo tem ${words} palavras e o máximo no modo Ao vivo é ${limits.wordsBlock}. Divida o slide ou passe a explicação para as notas.`);
    else if (words > limits.wordsWarn) report('R7', 'warn', id, `O corpo tem ${words} palavras; o modo ${limits.label} pede até ${limits.wordsWarn}. ${mode === 'live' ? 'Deixe os termos-chave e passe as frases para as notas.' : 'Corte ou divida em dois slides.'}`);
    const groups = [['bullets', 'tópicos', limits.items], ['blocks', 'blocos', limits.items], ['steps', 'etapas', limits.steps], ['kpis', 'indicadores', 4], ['columns', 'colunas', 3]];
    for (const [field, name, max] of groups) {
      const count = list(slide[field]).length;
      if (count > max) report('R8', 'warn', id, `O slide tem ${count} ${name}; o limite é ${max}. Agrupe os parecidos ou divida em dois slides.`);
    }
    const depth = Math.max(0, ...list(slide.bullets).map((b) => (/^(\t\t|\s{4,}|\s*[-•]{2,})/.test(b) ? 2 : /^(\t|\s{2,}|\s*[-–•]\s)/.test(b) ? 1 : 0)));
    if (depth > (mode === 'live' ? 0 : 1)) report('R8', 'warn', id, 'Há tópicos dentro de tópicos demais. Traga o que importa para o primeiro nível.');
    if (table?.value) {
      const { header, rows } = table.value;
      if (rows.length > limits.tableRows || header.length > limits.tableCols) {
        report('R8', 'warn', id, `A tabela tem ${rows.length} linhas e ${header.length} colunas; o modo ${limits.label} comporta ${limits.tableRows} por ${limits.tableCols}. O excedente segue em slide de continuação ou no anexo; para evitar isso, mostre só o que prova o título.`);
      }
    }
  }

  // R9: notas
  const notes = String(slide.notes ?? '');
  const spoken = notes.replace(/^(fontes?|sources?|fuentes?)\s*:.*$/gim, '').trim();
  if (content) {
    if (mode === 'live' && !spoken) report('R9', 'warn', id, 'No modo Ao vivo a explicação fica nas notas, e este slide não tem nenhuma. Escreva o que será dito.');
    if (list(slide.refs).length && !/(fontes?|sources?|fuentes?)\s*:/i.test(notes)) report('R9', 'warn', id, 'As notas não dizem de onde veio o conteúdo. Acrescente arquivo e página, aba ou célula.');
    const visible = norm(slideTexts(slide).filter((t) => t.body).map((t) => t.text).join(' ')).match(/[a-z0-9]{4,}/g) || [];
    const said = new Set(norm(spoken).match(/[a-z0-9]{4,}/g) || []);
    if (visible.length >= 12 && said.size) {
      const unique = [...new Set(visible)];
      const shared = unique.filter((w) => said.has(w)).length / unique.length;
      if (shared > 0.8 && said.size < unique.length * 1.6) ctx.echoed.push(id);
    }
  }

  // R13, R15: gráfico
  if (chart?.error) report('R20', 'block', id, `O gráfico não pôde ser montado: ${chart.error}`);
  if (table?.error) report('R20', 'block', id, `A tabela não pôde ser montada: ${table.error}`);
  if (chart?.value) checkChart(slide, chart.value, ctx);

  // R11: um destaque
  const highlights = [slide.chart?.highlight, slide.table?.highlight].filter(Boolean).length;
  if (highlights > 1) report('R11', 'warn', id, 'Gráfico e tabela têm destaque no mesmo slide. Deixe só o que prova o título.');
  if (slide.chart?.highlight && chart?.value && !chart.value.highlight) report('R11', 'warn', id, `O destaque ${quote(slide.chart.highlight)} não aparece no gráfico. Escolha uma categoria ou série que esteja nele.`);
  if (slide.table?.highlight && table?.value && table.value.highlightRow === undefined) report('R11', 'warn', id, `O destaque ${quote(slide.table.highlight)} não aparece na tabela. Escolha uma linha que esteja nela.`);

  // R5: corpo que prova
  const hasBody = slideTexts(slide).some((t) => t.body) || chart?.value || table?.value;
  if (content && !hasBody && !chart?.error && !table?.error) report('R5', 'block', id, 'O slide tem título e nenhum corpo. Acrescente a prova ou remova o slide.');

  const parts = [...list(slide.bullets), ...list(slide.blocks).map((b) => `${b?.label ?? ''} ${b?.text ?? ''}`), ...list(slide.steps).map((b) => `${b?.label ?? ''} ${b?.text ?? ''}`)].filter((t) => String(t ?? '').trim());
  if (content && !['summary', 'closing'].includes(slide.type) && parts.length === 1 && !chart?.value && !table?.value && !list(slide.kpis).length && !list(slide.columns).length && !slide.takeaway
    && wordCount(parts[0]) <= 25 && !readNumbers(title, lang).length && !countsOne(title, slide, sources) && !relates(title, parts[0])) report('R5', 'warn', id, `O corpo tem um único item e ele não retoma o título: ${quote(parts[0], 60)}. Acrescente a prova do título, junte com outro slide ou escreva um título que cubra o que está escrito.`);

  // Título que anuncia uma lista do arquivo: os itens dela, e só eles, são os itens do slide.
  const promised = content && parts.length ? announcedList(title, sources, lang) : null;
  if (promised) {
    const items = [...parts, slide.nextStep].filter(Boolean);
    const part = title.match(PART);
    const found = promised.filter((x) => isShown(x, { bullets: items })).length;
    const wrong = part ? items.length > promised.length || items.some((x) => !promised.some((y) => isShown(y, { bullets: [x] }))) : found > 0 && (found < promised.length || items.length !== promised.length);
    if (wrong) report('R5', 'warn', id, `O título anuncia ${promised.length} itens, e o corpo mostra ${found} deles em ${items.length} ${items.length === 1 ? 'linha' : 'linhas'}. Mostre os ${promised.length}, sem misturar outra frase à lista, ou troque o título.`);
  }

  // Blocos rotulados: o título precisa ser retomado por algum deles.
  const cards = list(slide.blocks).filter((b) => b?.label && b?.text).map((b) => `${b.label} ${b.text}`);
  if (content && !['summary', 'closing'].includes(slide.type) && cards.length > 1 && cards.length === parts.length && !chart?.value && !table?.value && !list(slide.kpis).length && !slide.takeaway && !coversBlocks(title, cards, ctx)) {
    report('R5', 'warn', id, 'Nenhum dos blocos usa as palavras ou a data do título. Confira se um deles traz a prova; se não, acrescente-a ou escreva um título que cubra o que está escrito.');
  }

  if (wordCount(slide.takeaway) && sentenceCount(slide.takeaway) > 2) report('R8', 'warn', id, `A conclusão ao lado tem ${sentenceCount(slide.takeaway)} frases e pesa mais que o gráfico. Deixe uma ou duas e passe o resto para uma tabela, outro slide ou as notas.`);
  checkVoice(slide, ctx);
  checkOwners(slide, ctx);

  // R20: origem
  checkTrace(slide, ctx, chart?.value, table?.value);
  if (content && !list(slide.refs).length && sources.length) report('R20', 'warn', id, 'O slide não aponta para nenhum trecho dos arquivos. Indique a origem ou confirme que ele deve ficar.');
  for (const ref of list(slide.refs)) if (sources.length && !findBlock(ref, sources)) report('R20', 'warn', id, `A referência "${ref}" não existe nos arquivos lidos. Corrija ou apague.`);
  if (sources.length) {
    const strange = [...new Set(list(slide.steps).map((s) => String(s?.who ?? '').trim()).filter((who) => who && !writtenIn(who, sources)))];
    if (strange.length) report('R20', 'warn', id, `Quem faz: ${strange.map((w) => quote(w, 40)).join(', ')} não ${strange.length > 1 ? 'aparecem' : 'aparece'} nos arquivos. Confira o nome da área ou do papel.`);
  }
  checkCases(slide, ctx);
  const visibleText = slideTexts(slide).map((t) => t.text).join(' ');
  if (/(lembr|remember|ret[eé]m|retain|aprend|recuerd)/i.test(visibleText) && /\b10\s?%/.test(visibleText) && /\b20\s?%/.test(visibleText) && /\b30\s?%/.test(visibleText)) {
    report('R20', 'warn', id, 'A escala "lembramos 10% do que lemos, 20% do que ouvimos" não tem apoio em pesquisa. Atribua a frase a quem a escreveu ou retire-a.');
  }
}

/** "É ou não é": o exemplo e o caso parecido precisam ter apoio nos trechos citados. Só avisa: a pessoa pode ter escrito o caso. */
function checkCases(slide, { sources, report }) {
  const blocks = list(slide.blocks);
  if (slide.type !== 'blocks' || blocks.length < 3 || blocks.length > 4 || !(slide.visual?.form === 'contraste' || (!slide.visual?.form && saysContrast(blocks)))) return;
  const cited = list(slide.refs).map((ref) => findBlock(ref, sources)?.block).filter(Boolean);
  if (!cited.length) return; // slide sem origem já tem aviso próprio
  const known = contentRoots(cited.flatMap((b) => [b.text, ...list(b.items).map((i) => (typeof i === 'string' ? i : i?.text)), ...(b.table?.columns || []).map((c) => c.name), ...(b.table?.rows || []).flat().map(cellText)]).join(' \n '));
  const lost = blocks.slice(1, 3).filter((b) => {
    const said = [...contentRoots(b.text || b.label)];
    return said.length && said.filter((w) => known.has(w)).length / said.length < 0.6;
  });
  if (lost.length) report('R20', 'warn', slide.id, `Não achei este caso no arquivo. Confira se ele é seu ou se foi inventado. ${lost.map((b) => quote(b.text || b.label, 60)).join('; ')}`);
}

const sentenceCount = (text) => String(text ?? '').split(/(?<=[.!?])\s+(?=\p{Lu})/u).filter((t) => t.trim()).length;

// "O material não traz a data": quem fala é o programa. A plateia nunca viu o material.
const TOOL_VOICE = /\b(?:(?:o|do|no|pelo) material|(?:os|dos|nos|pelos) arquivos?|the (?:source )?(?:material|files?)|el material|los archivos) (?:(?:nao|does not|do not|doesn't|don't|no) )?(?:traz(?:em)?|diz(?:em)?|informa[m]?|mostra[m]?|cita[m]?|nomeia[m]?|explica[m]?|detalha[m]?|separa[m]?|define[m]?|apresenta[m]?|menciona[m]?|registra[m]?|atribui|permite[m]?|say|says|show|shows|state|states|provide|provides|mention|mentions|name|names|explain|explains|dice[n]?|indica[n]?|muestra[n]?|trae[n]?)\b[^.;]{0,40}/;

function checkVoice(slide, { mode, report, pool }) {
  for (const { field, text, body } of slideTexts(slide)) {
    // No modo Documento as notas falam com quem revisa; ao vivo, elas são ditas.
    if (!body && field !== 'título' && !(field === 'notas' && mode === 'live')) continue;
    const match = unaccent(text).match(TOOL_VOICE);
    if (!match || pool.text.includes(norm(match[0]))) continue;
    const found = String(text).slice(match.index, match.index + match[0].length);
    report('R9', 'warn', slide.id, `O texto fala do material com a plateia (${field}): ${quote(found.trim(), 60)}. Diga o que falta decidir ou saber ("Data a definir") ou deixe a ressalva só para quem revisa.`);
  }
}

const OWNER_COLUMN = /respons|lider|\bdono|owner|\blead\b|gerente|quem|encargad/;
const FULL_NAME = /^(\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+)(?= \p{Ll})/u;

/** Trechos do arquivo que valem como uma afirmação só (parágrafo, item, linha de tabela), e as pessoas que os arquivos nomeiam. */
function sourceUnits(sources, lang) {
  const units = [];
  const people = new Set();
  const add = (text) => {
    if (!text) return;
    units.push({ text: norm(text), dates: takeDates(digitDates(text, lang), lang).dates });
    for (const part of String(text).split(/(?<=[.!?])\s+/)) { const name = part.trim().match(FULL_NAME)?.[1]; if (name) people.add(name); }
  };
  for (const source of sources) for (const block of list(source.blocks)) {
    if (block.type !== 'heading') add(block.text);
    for (const item of list(block.items)) add(typeof item === 'string' ? item : item?.text);
    if (!block.table) continue;
    const owners = block.table.columns.map((c, i) => (OWNER_COLUMN.test(norm(c.name)) ? i : -1)).filter((i) => i >= 0);
    for (const row of block.table.rows) {
      add(row.map(cellText).join(' | '));
      for (const i of owners) if (/^\p{Lu}\p{Ll}+( \p{Lu}\p{Ll}+)+$/u.test(cellText(row[i]))) people.add(cellText(row[i]));
    }
  }
  return { units, people: [...people] };
}

const sameDay = (a, b) => a.d && a.d === b.d && a.m === b.m && (!a.y || !b.y || a.y === b.y);

/** Pessoa, tarefa e prazo na mesma frase precisam estar juntos em um trecho do arquivo. */
function checkOwners(slide, ctx) {
  const { sources, lang, report } = ctx;
  ctx.owners ||= sourceUnits(sources, lang);
  const { units, people } = ctx.owners;
  if (!people.length) return;
  for (const { field, text } of slideTexts(slide)) {
    for (const sentence of String(text).split(/(?<=[.!?;])\s+/)) {
      const name = people.find((p) => sentence.includes(p));
      if (!name) continue;
      const after = digitDates(sentence.slice(sentence.indexOf(name) + name.length), lang);
      const { rest, dates } = takeDates(after, lang);
      const date = dates.filter((d) => d.d)[0];
      if (!date) continue;
      // Outra pessoa no meio: a data pode ser dela.
      if (people.some((p) => p !== name && sentence.includes(p))) continue;
      const both = units.filter((u) => u.text.includes(norm(name)) && u.dates.some((d) => sameDay(d, date)));
      const task = rest.replace(/\b(até|em|no dia|by|on|hasta)\b/giu, ' ');
      if (both.some((u) => !contentRoots(task).size || sharedWords(task, u.text.replaceAll(norm(name), ' ')))) continue;
      report('R20', 'warn', slide.id, `Nenhum trecho dos arquivos junta ${name}, essa tarefa e a data ${date.text}${both.length ? ': a data está ligada a outra tarefa' : ''} (${field}). Confira o prazo ou retire a data.`);
    }
  }
}

/** "37 defeitos abertos" num slide e "Defeitos abertos: 44" no gráfico de outro: o leitor vê contradição onde há duas medidas. */
function checkSameName(slides, { sources, lang, report }) {
  for (const slide of slides) {
    const chart = slide.chart ? safely(() => resolveChart(slide.chart, sources, lang)).value : null;
    for (const series of list(chart?.series)) {
      const name = norm(series.name).replace(/\s*[([].*$/, '');
      if (!chart.isTime || name.split(' ').length < 2) continue;
      const known = new Set([...series.values, chart.total?.[chart.series.indexOf(series)]]);
      const last = series.values.findLast((v) => v !== null);
      for (const other of slides) for (const { text, body } of slideTexts(other)) {
        if (!body && text !== other.title) continue;
        const said = readNumbers(text, lang).find((n) => !n.percent && !known.has(n.value) && norm(text.slice(n.index + n.token.length)).startsWith(name));
        if (!said) continue;
        const at = slides.indexOf(other) + 1;
        report('R20', 'warn', slide.id, `O slide ${at} diz "${said.token.trim()} ${name}", e aqui a série "${series.name}" termina em ${formatShort(last, lang)}. Se são medidas diferentes (saldo e movimento do mês), escreva isso no slide.`);
        return;
      }
    }
  }
}

/** O fecho que repete, linha por linha, uma tabela já mostrada não conclui nada. */
function checkClosingRepeats(slides, { sources, lang, report }) {
  const closing = slides.find((s) => s.type === 'closing');
  const bullets = list(closing?.bullets);
  if (bullets.length < 2) return;
  for (const slide of slides) {
    if (slide === closing || slide.type === 'appendix' || !slide.table) continue;
    const rows = list(safely(() => resolveTable(slide.table, sources, lang)).value?.rows).map((r) => r.join(' | '));
    const same = (bullet, row) => {
      const mine = takeDates(bullet, lang).dates;
      return mine.length > 0 && mine.every((d) => takeDates(row, lang).dates.some((o) => sameDay(d, o))) && sharedWords(bullet, row) >= 2;
    };
    if (bullets.every((b) => rows.some((r) => same(b, r)))) {
      report('R6', 'warn', closing.id, `O fecho repete a tabela do slide ${slides.indexOf(slide) + 1}. Diga o que se conclui dela ou o que precisa ser decidido.`);
      return;
    }
  }
}

function checkChart(slide, chart, { report, deck, opts, sources }) {
  const id = slide.id;
  const { kind } = slide.chart;
  if (kind && !['bar', 'column', 'line', 'pie', 'stacked'].includes(kind)) report('R13', 'block', id, `O tipo de gráfico "${kind}" não é aceito. Use barras, colunas, linha ou pizza.`);
  if (kind === 'pie') {
    if (chart.categories.length > MAX_PIE_SLICES) report('R13', 'warn', id, `A pizza tem ${chart.categories.length} fatias; o limite é ${MAX_PIE_SLICES}. Use barras ordenadas.`);
    if (chart.isTime) report('R13', 'warn', id, 'A pizza não mostra evolução no tempo. Use linha ou colunas.');
    if (!chart.additive && chart.type !== 'percent') report('R13', 'warn', id, `A pizza pede partes de um todo, e "${chart.series[0].name}" não é um valor que se soma. Use barras.`);
  } else if (kind === 'line' && !chart.isTime) {
    report('R13', 'warn', id, `A linha sugere passagem do tempo, e "${slide.chart.category}" não é tempo. Use barras ordenadas.`);
  }
  if (chart.isTime && !chart.regular) report('R13', 'warn', id, `As datas de "${slide.chart.category}" não têm intervalo regular: são ocorrências, e ligá-las sugere uma evolução que não existe. Use uma tabela ou some por categoria.`);
  if (!chart.isTime && chart.categories.length > MAX_CATEGORIES) report('R13', 'warn', id, `O gráfico tem ${chart.categories.length} categorias; o limite é ${MAX_CATEGORIES}. Junte as menores em "Outros".`);
  if (chart.omitted) report('R13', 'report', id, `O gráfico mostra ${chart.categories.length} de ${chart.categoryCount} categorias. As demais não podem ser somadas e ficaram fora.`);
  if (chart.truncated) report('R20', 'warn', id, `A tabela "${chart.tableName}" foi lida em parte: faltam ${chart.truncated} linhas. O gráfico pode não representar o total.`);

  for (const series of chart.series) {
    if (looksForecast(series.name) && !series.forecast?.some(Boolean)) {
      report('R15', 'block', id, `A série "${series.name}" é previsão, orçamento ou meta, mas aparece com o mesmo traço do realizado. Marque-a como prevista.`);
    }
  }
  const marked = chart.series.some((s) => s.forecast?.some(Boolean));
  if (chart.categories.some((c) => looksForecast(c)) && !marked) {
    report('R15', 'block', id, 'Há períodos previstos misturados aos realizados com o mesmo traço. Indique onde começa a previsão.');
  }
  if (chart.isTime && !marked) {
    const lang = findBlock(slide.chart.tableRef, sources)?.source.lang;
    const today = timeKey(opts.date || deck.date, lang) || timeKey(new Date().toISOString().slice(0, 10));
    const last = chart.labels[chart.labels.length - 1];
    const lastKey = timeKey(last, lang) || 0;
    const limit = today % 10000 === 0 ? today + 1231 : today % 100 === 0 ? today + 31 : today;
    const lastStart = lastKey % 10000 === 0 ? lastKey + 101 : lastKey;
    if (lastKey >= 19000000 && lastStart > limit) report('R15', 'warn', id, `O gráfico vai até ${last}, depois da data da apresentação. Diga a partir de quando os valores são previsão.`);
  }
}

function userPool(slide, { deck, opts }) {
  const text = [opts.author, deck.author, opts.date, deck.date, opts.audience, opts.objective, opts.instructions].filter(Boolean).join(' \n ');
  return text + (slide.userInput ? ` \n ${slide.userInput}` : '');
}

/** Contagem pequena por extenso: null se tem lastro, 'warn' se é possível e não comprovada, 'block' se nada a sustenta. */
function judgeCount(n, text, { pool, lang, itemCounts, shown, user, partners }) {
  const after = text.slice(n.index + n.token.length);
  const before = norm(text.slice(Math.max(0, n.index - 24), n.index));
  const [noun = ''] = countedWords(after, lang);
  if (itemCounts.has(n.value) && !TIME_NOUN[noun]) return null; // quatro tópicos não comprovam "quatro meses"
  // "Duas das cinco" está no arquivo: a conta é dele. Se o arquivo não diz cinco de quê, só avisa.
  const partner = partners.get(n);
  if (partner) {
    const [whole = ''] = countedWords(text.slice(partner.index + partner.token.length), lang);
    return !whole || pool.counts.some((c) => c.value === partner.value && sameThing(whole, c.words)) ? null : 'warn';
  }
  // Nome próprio que contém um número ("Três Lagoas").
  const next = after.match(/^\s+(\p{Lu}[\p{L}'’-]*)/u);
  if (next && pool.text.includes(norm(`${n.token} ${next[1]}`))) return null;
  const evidence = [...pool.counts, ...user];
  // Doze linhas de meses não comprovam "doze clientes".
  const equal = evidence.filter((c) => c.value === n.value && (!c.time || TIME_NOUN[noun]));
  if (/^(barra|coluna|linha|fatia|bar|column|line|slice)$/.test(noun) && shown.some((c) => c.value >= n.value)) return null;
  if (noun && equal.some((c) => sameThing(noun, c.words))) return null;
  if (shown.some((c) => c.value === n.value && (!noun || ORGANIZERS.has(noun) || sameThing(noun, c.words)))) return null;
  if ((!noun || ORGANIZERS.has(noun)) && (equal.length || (!noun && n.value <= 2))) return null;
  const tables = evidence.filter((c) => c.table);
  // "Os outros seis": o total menos os que a frase já destacou.
  if (/\b(outros|outras|demais|restantes|other|remaining|otros|otras)$/.test(before) && tables.some((c) => c.value > n.value && c.value - n.value <= 4)) return null;
  const unit = TIME_NOUN[noun];
  if (unit) {
    if (TIME_IDIOM.has(`${n.value}${unit}`) || equal.some((c) => sameThing(noun, c.words))) return null;
    // Um "4" qualquer no arquivo não comprova "quatro meses".
    if (pool.numbers.some((x) => x.value === n.value && !x.needs)) return unit === 'm' && !shown.some((c) => c.value === n.value) ? 'warn' : null;
    if (tables.some((c) => c.time && c.value === n.value) || shown.some((c) => c.value === n.value && c.words.includes('mes') === (unit === 'm'))) return null;
    return tables.some((c) => c.time && c.value >= n.value) ? 'warn' : 'block';
  }
  if (noun) {
    const column = tables.filter((c) => sameThing(noun, c.words));
    if (column.length) return column.some((c) => c.value >= n.value) ? 'warn' : 'block';
    if (evidence.some((c) => !c.listed && sameThing(noun, c.words))) return 'block';
  }
  return equal.length ? 'warn' : 'block';
}

function checkRatios(text, field, { pool, local, slide, userText, report, id }) {
  const plain = norm(text);
  for (const { find, said, percent } of RATIOS) {
    const found = plain.match(find)?.[1];
    if (!found || said.test(pool.text) || said.test(userText)) continue;
    if (list(slide.calc).some((c) => said.test(norm(`${c.text} ${c.note}`)))) continue;
    // "Menos da metade" e "mais da metade" são comparações: 45% prova a primeira e desmente a segunda.
    const side = percent[0] === 50 && plain.match(/\b(menos d[ae]|abaixo d[ae]|quase(?: a)?|nem(?: a)?|less than|under|almost|nearly|menos de la|casi la|mais d[ae]|acima d[ae]|more than|over|mas de la) (?:metade|half|mitad)\b/)?.[1];
    if (side) {
      const [from, to] = /^(quase|almost|nearly|casi)/.test(side) ? [42, 50] : /^(mais|acima|more|over|mas)/.test(side) ? [50, 100] : [0, 50];
      if (local.some((x) => x.registered && x.type === 'percent' && Math.abs(x.value) > from && Math.abs(x.value) < to && sharedWords(x.note || '', text))) continue;
    } else if (local.some((x) => x.type === 'percent' && !x.needs && percent.some((p) => Math.abs(Math.abs(x.value) - p) <= 1.5))) continue;
    report('R20', 'warn', id, `A proporção ${quote(found)} (${field}) não está escrita nos arquivos nem numa conta registrada. Confirme com os números da fonte ou troque pelo valor exato.`);
  }
}

function checkTrace(slide, ctx, chart, table) {
  const { report, pool, lang, deck } = ctx;
  const id = slide.id;
  const texts = slideTexts(slide, lang);
  if (slide.type === 'cover') {
    if (deck.title && deck.title !== slide.title) texts.push({ field: 'título da capa', text: String(deck.title), body: false });
    if (deck.subtitle) texts.push({ field: 'subtítulo', text: String(deck.subtitle), body: false });
  }
  const context = norm(texts.map((t) => t.text).join(' '));

  // Contas registradas: só valem depois de refeitas, com cada parcela achada na fonte.
  const local = [];
  const failed = []; // números já barrados pela própria conta: uma mensagem basta
  for (const calc of list(slide.calc)) {
    const result = safely(() => evalExpr(calc.expr));
    if (result.error) { report('R20', 'block', id, `A conta de ${quote(calc.text)} não fecha: ${result.error} Corrija a conta ou retire o número.`); continue; }
    const written = readNumbers(calc.text, lang)[0];
    let factor = 1;
    if (written) {
      const tol = Math.max(tolerance(written), written.half * 1.0001);
      const target = Math.abs(written.value);
      const closes = (value) => Math.abs(Math.abs(value) - target) <= tol;
      if (!closes(result.value)) {
        // "310+42" para "R$ 352 mil": vale se cada parcela estiver escrita nos arquivos em mil, na mesma moeda. Só soma e subtração.
        if (written.multiplier !== 1 && closes(result.value * written.multiplier) && sameScaleSum(calc.expr, written, pool)) factor = written.multiplier;
        else {
          const scale = [1000, 1e6, 1e9].find((k) => closes(result.value * k));
          report('R20', 'block', id, scale
            ? `A conta ${quote(calc.expr)} dá ${formatShort(result.value, lang)}, e o slide diz ${quote(calc.text)}: falta a escala. Escreva as parcelas por inteiro, como estão nos arquivos (R$ 310 mil vira 310000).`
            : `A conta ${quote(calc.expr)} dá ${formatShort(result.value, lang)}, e o slide diz ${quote(calc.text)}. Corrija a conta ou o número.`);
          failed.push(written);
          continue;
        }
      }
    }
    const missing = exprLiterals(calc.expr).filter((n) => !isFormulaConstant(n, calc.expr)
      && matchNumber({ value: n, half: decimalHalf(n), decimals: 1, multiplier: 1 }, pool.numbers, `${context} ${norm(calc.note)} ${norm(calc.text)}`) !== 'ok');
    // A mesma escala tem de valer para todas as parcelas: mil com mil, milhão com milhão.
    const sameScale = [...new Set(pool.scaled.map((e) => e.multiplier))].some((k) => missing.every((n) => pool.scaled.some((e) => e.multiplier === k && Math.abs(e.value - Math.abs(n)) < 1e-9)));
    if (missing.length && !sameScale) {
      report('R20', 'block', id, `A conta de ${quote(calc.text)} usa ${missing.map((n) => formatShort(n, lang)).join(', ')}, que não ${missing.length > 1 ? 'aparecem' : 'aparece'} nos arquivos. Use só valores da fonte.`);
      if (written) failed.push(written);
      continue;
    }
    local.push({ value: result.value * factor, note: `${calc.note} ${calc.text}`, type: written?.percent ? 'percent' : written?.currency ? 'currency' : 'number', currency: written?.currency || '', registered: true });
  }

  if (chart) {
    const currency = currencyOf(chart.unit);
    const multiplier = unitMultiplier(chart.unit) * 1;
    const push = (value, type = chart.type, needs, label = '') => {
      local.push({ value, type, currency, needs, label });
      if (multiplier !== 1 && type !== 'percent') local.push({ value: value * multiplier, type, currency, needs });
    };
    chart.series.forEach((series, s) => {
      const whole = chart.total?.[s];
      if (whole) push(whole);
      series.values.forEach((v, i) => {
        if (v === null) return;
        push(v);
        if (whole && chart.type !== 'percent') push((v / whole) * 100, 'percent', (t) => cites(t, chart.labels[i]), `participação de ${chart.labels[i]} em ${series.name}`);
      });
    });
  }
  local.sort((a, b) => Math.abs(a.value) - Math.abs(b.value));

  const counts = new Set([
    ...['bullets', 'blocks', 'steps', 'columns', 'kpis'].map((f) => list(slide[f]).length), ...list(slide.columns).map((c) => list(c?.items).length),
    slide.nextStep ? list(slide.bullets).length + 1 : 0, chart?.categories.length, chart?.categoryCount, chart?.series.length, slide.chart?.top, table?.rows.length, table?.totalRows, slide.table?.top,
  ].filter((n) => n > 0));
  if (slide.type === 'summary' || slide.type === 'agenda' || slide.type === 'closing') counts.add(list(deck.slides).filter((s) => s.type === 'section').length);

  const user = userPool(slide, ctx);
  const userNumbers = readNumbers(user, lang).map((n) => ({ value: n.value, type: n.percent ? 'percent' : n.currency ? 'currency' : 'number', currency: n.currency })).sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  const userCounts = readNumbers(user, lang).map((n) => ({ value: n.value, words: countedWords(`${n.worded ? '' : n.unit || ''} ${user.slice(n.index + n.token.length)}`, lang) }));
  const itemCounts = new Set([
    ...['bullets', 'blocks', 'steps', 'columns', 'kpis'].map((f) => list(slide[f]).length), ...list(slide.columns).map((c) => list(c?.items).length),
    slide.nextStep ? list(slide.bullets).length + 1 : 0,
  ].filter((n) => n > 1));
  const column = (name) => String(name ?? '').split(/[^\p{L}]+/u).filter(Boolean).map(root);
  const shown = [
    ...(chart ? [chart.categories.length, chart.categoryCount].map((value) => ({ value, words: [...column(slide.chart.category), ...(chart.isTime ? ['mes', 'trimestre', 'ano', 'periodo'] : [])] })) : []),
    ...(chart ? [{ value: chart.series.length, words: ['serie'] }] : []),
    ...(table ? [table.rows.length, table.totalRows].map((value) => ({ value, words: table.header.flatMap(column) })) : []),
  ];
  const userDates = takeDates(user, lang).dates;
  const userText = norm(user);
  const userDatePool = { dates: userDates, years: new Set([...userDates.map((d) => d.y), ...userNumbers.map((n) => n.value)]) };

  const titleNumbers = [];
  const bodyNumbers = [];
  const names = new Set();
  const words = new Set([...pool.words, ...(userText.match(/[a-z0-9]+/g) || []), ...pool.names.flatMap((n) => norm(n).match(/[a-z0-9]+/g) || [])]);

  for (const { field, text, body, lines } of texts) {
    const masked = maskNonClaims(digitDates(text, lang), pool);
    const { rest: undated, dates } = takeDates(masked, lang);
    for (const d of dates) {
      if (matchDate(d, pool) || pool.text.includes(norm(d.text))) continue;
      if (matchDate(d, userDatePool)) continue;
      report('R20', 'block', id, `A data ${quote(d.text)} (${field}) não está nos arquivos. Corrija ou retire.`);
    }

    let rest = maskOrdinals(undated);
    rest = rest.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/g, (m) => {
      if (!pool.text.includes(norm(m)) && !userText.includes(norm(m))) report('R20', 'block', id, `O endereço ${quote(m)} (${field}) não está nos arquivos. Corrija ou retire.`);
      return blank(m);
    });
    rest = rest.replace(/(?<![\p{L}\p{N}])\d{1,2}(?::|h)\d{2}(?![\p{L}\p{N}])/gu, (m) => {
      if (!pool.text.includes(norm(m)) && !userText.includes(norm(m))) report('R20', 'block', id, `O horário ${quote(m)} (${field}) não está nos arquivos. Corrija ou retire.`);
      return blank(m);
    });
    // Códigos com letras e dígitos (ISO-9001, B2B): valem como texto, não como número.
    rest = rest.replace(/(?<![\p{L}\p{N}$])\p{L}+-?\d[\p{L}\p{N}-]*(?![\p{L}\p{N}])/gu, (m) => {
      if (!pool.text.includes(norm(m)) && !userText.includes(norm(m))) report('R20', 'warn', id, `O código ${quote(m)} (${field}) não aparece nos arquivos. Confira.`);
      return blank(m);
    });

    checkRatios(text, field, { pool, local, slide, userText, report, id });
    // "Dois terços" é proporção, não contagem de dois.
    for (const m of unaccent(rest).matchAll(RATIO_ANY)) rest = `${rest.slice(0, m.index)}${blank(m[0])}${rest.slice(m.index + m[0].length)}`;
    for (const n of findWordNumbers(rest, lang).filter((x) => x.vague)) {
      const said = norm(`${n.text} ${rest.slice(n.index + n.text.length).match(/^\s+(?:de\s+|of\s+)?\p{L}+/u)?.[0] || ''}`);
      if (!pool.text.includes(said) && !userText.includes(said)) report('R20', 'warn', id, `A quantidade vaga ${quote(said)} (${field}) não está nos arquivos. Escreva o número da fonte ou retire.`);
    }

    const numbers = readNumbers(rest, lang);
    const partners = new Map(partsOf(rest, numbers).filter(([a, b]) => pool.pairs.has(`${a.value}/${b.value}`)).flatMap(([a, b]) => [[a, b], [b, b]]));
    const judged = new Set();
    for (const [part, whole] of partsOf(rest, numbers)) {
      if ([part, whole].some((n) => n.percent || n.currency || n.points || n.multiplier !== 1 || n.decimals) || whole.value > 50) continue; // os maiores são conferidos um a um
      const verdict = judgeShare(part, whole, sentenceAt(rest, part.index), { pool, userText, local });
      // "17 das 31 horas": soma da tabela, com o nome da categoria na frase.
      if (!verdict || (verdict === 'warn' && matchNumber(part, pool.numbers.filter((x) => x.needs), context) === 'ok')) continue;
      judged.add(part);
      const claim = quote(rest.slice(part.index, whole.index + whole.token.length));
      if (verdict === 'block') report('R20', 'block', id, `A contagem ${claim} (${field}) não bate com os arquivos, que dão outro número para o mesmo total. Corrija ou registre a conta.`);
      else report('R20', 'warn', id, `Não consegui confirmar nos arquivos a contagem ${claim} (${field}). Confira.`);
    }
    for (const n of numbers) {
      if (judged.has(n)) { if (body) bodyNumbers.push(n); continue; }
      const bare = !n.percent && !n.currency && !n.points && n.multiplier === 1 && n.decimals === 0;
      if (n.worded && bare && n.value <= 50) {
        if (body) bodyNumbers.push(n);
        if (matchNumber(n, local.filter((x) => x.registered), context)) continue;
        const verdict = judgeCount(n, rest, { pool, lang, itemCounts, shown, user: userCounts, partners });
        const claim = quote(`${n.token}${rest.slice(n.index + n.token.length).match(/^(?:\s+[\p{L}'’-]+){0,2}/u)[0]}`);
        if (verdict === 'block') report('R20', 'block', id, `A contagem ${claim} (${field}) não está nos arquivos nem na contagem de itens do slide. Corrija, registre a conta ou retire.`);
        else if (verdict) report('R20', 'warn', id, `Não consegui confirmar nos arquivos a contagem ${claim} (${field}). Confira.`);
        continue;
      }
      const isYear = bare && (/^\d{4}$/.test(n.digits) || (n.worded && /\b(em|de|ate|desde|ano|in|of|since|by)\s*$/i.test(rest.slice(0, n.index)))) && n.value >= 1900 && n.value < 2100;
      if (isYear) {
        if (pool.years.has(Math.abs(n.value)) || !['unnamed', null].includes(matchNumber(n, pool.numbers, context)) || userDatePool.years.has(Math.abs(n.value))) continue;
        report('R20', 'block', id, `O ano ${n.digits || n.value} (${field}) não está nos arquivos. Corrija ou retire.`);
        continue;
      }
      if (bare && n.value <= 50 && counts.has(Math.abs(n.value))) continue;
      if (field === 'título') titleNumbers.push(n);
      if (body) bodyNumbers.push(n);
      const label = shownToken(n);
      const best = [matchNumber(n, local, context), matchNumber(n, pool.numbers, context)];
      if (best.includes('ok')) continue;
      if (failed.some((f) => Math.abs(f.value - n.value) < 1e-9 && f.percent === n.percent && f.currency === n.currency)) continue;
      if (matchNumber(n, userNumbers, context)) {
        if (slide.userInput) report('R20', 'warn', id, `O número ${label} (${field}) veio do seu pedido, não dos arquivos. Confira se pode ser citado.`);
        continue;
      }
      if (best.includes('coarse')) {
        report('R20', 'warn', id, `O número ${label} (${field}) só casa com os arquivos por um arredondamento de mais de 5%. Escreva o valor com mais uma casa.`);
        continue;
      }
      // "12,400" vem de um arquivo em inglês e a apresentação está em português: é o mesmo texto da fonte.
      if (/[.,]/.test(n.digits || '') && ctx.sources.some((s) => base(s.lang) !== base(lang)) && new RegExp(`(?<![\\d.,])${escapeRegex(norm(n.digits))}(?![\\d]|[.,]\\d)`).test(pool.text)) {
        report('R20', 'warn', id, `O número ${label} (${field}) está no formato de outro idioma. Reescreva-o no idioma da apresentação.`);
        continue;
      }
      if (best.includes('unit')) {
        report('R20', 'warn', id, `O número ${label} (${field}) existe nos arquivos, mas com outra unidade. Confira se é ${n.percent ? 'mesmo uma porcentagem' : 'mesmo esse valor em dinheiro'}.`);
        continue;
      }
      if (best.includes('unnamed')) {
        report('R20', 'warn', id, `O número ${label} (${field}) só existe como ${quote(n.near)}, calculado da tabela, e o texto não diz isso. Confira se é dele que o slide fala e escreva o nome.`);
        continue;
      }
      report('R20', 'block', id, `O número ${label} (${field}) não está nos arquivos nem numa conta registrada. Corrija, registre a conta ou retire.`);
    }

    for (const match of text.matchAll(/[“"«]([^“”"«»]*)[”"»]/g)) {
      const said = match[1];
      if (said.length < 8 || said.length > 400 || wordCount(said) < 3) continue;
      const pieces = said.split(/\s*(?:\[\.\.\.\]|\[…\]|…|\.\.\.)\s*/).map((p) => norm(p).replace(/^[^a-z0-9]+|[^a-z0-9%]+$/g, '')).filter(Boolean);
      if (!pieces.every((p) => pool.text.includes(p) || userText.includes(p))) report('R20', 'block', id, `A citação ${quote(said, 60)} (${field}) não está escrita assim nos arquivos. Copie o trecho exato ou retire as aspas.`);
    }
    if (base(lang) !== 'de' && ctx.sources.length) for (const name of unknownNames(maskNonClaims(lines ?? text, pool), words)) names.add(name);
  }
  if (names.size) report('R20', 'warn', id, `${names.size > 1 ? 'Estes nomes não aparecem' : 'Este nome não aparece'} nos arquivos: ${[...names].slice(0, 6).join(', ')}. Confira a grafia e a origem.`);

  // R5: número do título também no corpo
  // Título copiado do arquivo, palavra por palavra: o texto do autor é a própria prova e o corpo traz a continuação.
  if (isContent(slide) && titleNumbers.length && !quotesSource(slide, ctx)) {
    const shown = [...bodyNumbers];
    const exact = (value, percent) => shown.push({ value, half: 0, percent });
    if (chart) {
      const whole = chart.total?.[0];
      const multiplier = unitMultiplier(chart.unit);
      for (const series of chart.series) for (const v of series.values) {
        if (v === null) continue;
        exact(v, chart.type === 'percent');
        if (multiplier !== 1) exact(v * multiplier);
        if (slide.chart.kind === 'pie' && whole) exact((v / whole) * 100, true);
      }
    }
    if (table && slide.table.tableRef) {
      const sourceLang = findBlock(slide.table.tableRef, ctx.sources)?.source.lang || lang;
      const found = findBlock(slide.table.tableRef, ctx.sources)?.block.table;
      for (const row of table.rows) row.forEach((cell, i) => {
        const parsed = safely(() => parseNumber(cell, sourceLang)).value;
        if (!parsed || !Number.isFinite(parsed.value)) return;
        const column = found?.columns.find((c) => c.name === table.header[i]);
        exact(parsed.value, parsed.type === 'percent' || column?.type === 'percent');
        const multiplier = unitMultiplier(`${column?.unit || ''} ${String(column?.name || '').match(/[([].*[)\]]/)?.[0] || ''}`);
        if (multiplier !== 1) exact(parsed.value * multiplier);
      });
    }
    for (const n of titleNumbers) {
      const size = Math.abs(n.value);
      const tol = tolerance(n);
      if (!shown.some((s) => Math.abs(Math.abs(s.value) - size) <= Math.max(tol, s.half || 0) * (1 + 1e-9) + 1e-9)) {
        report('R5', 'block', id, `O título diz ${shownToken(n)}, mas esse número não aparece no corpo. Mostre-o no gráfico, na tabela ou no texto, ou tire-o do título.`);
      }
    }
  }
}

function shownToken(n) {
  const token = n.token.trim();
  return `"${token}${n.percent && !/%|cento|cent/i.test(token) ? '%' : ''}"`;
}
function formatShort(value, lang) {
  try { return new Intl.NumberFormat(lang, { maximumFractionDigits: 4 }).format(value); } catch { return String(value); }
}
const decimalHalf = (n) => 0.5 * 10 ** -((String(n).split('.')[1] || '').length);

/** Soma ou subtração em que toda parcela aparece nos arquivos na escala do resultado ("R$ 310 mil" e "R$ 42 mil" para "R$ 352 mil"). */
function sameScaleSum(expr, written, pool) {
  if (!/^[\d.,\s+()-]+$/.test(expr)) return false;
  return exprLiterals(expr).every((n) => pool.scaled.some((e) => e.multiplier === written.multiplier && Math.abs(e.value - n) < 1e-9
    && (written.currency ? sameCurrency(written.currency, e.currency) : !e.currency)));
}

/** 1, 100 e potências de escala, e o divisor de uma média escrita por extenso: (a+b+c)/3. */
function isFormulaConstant(n, expr) {
  if ([0, 1, 100, 1000, 1e6, 1e9].includes(n)) return true;
  for (const m of String(expr).matchAll(/\(([^()]+)\)\s*[/÷]\s*(\d+)(?![\d.,])/g)) {
    if (Number(m[2]) === n && m[1].split('+').length === n) return true;
  }
  return false;
}

// ================================================================ cenas

const toRgb = (hex) => {
  const h = String(hex ?? '').replace('#', '');
  return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : null;
};
export function contrastRatio(a, b) {
  const [x, y] = [toRgb(a), toRgb(b)];
  if (!x || !y) return null;
  const luminance = (rgb) => {
    const [r, g, bl] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (light + 0.05) / (dark + 0.05);
}
const hexColors = (value) => (typeof value === 'string' ? (toRgb(value) ? [value] : []) : value && typeof value === 'object' ? Object.values(value).flatMap(hexColors) : []);
const elementText = (el) => list(el.paras).map((p) => list(p.runs).map((r) => r.text).join('')).join(' ').trim();
const ROLE_NAME = { title: 'título', body: 'corpo', label: 'rótulo', source: 'linha de fonte', footer: 'rodapé', number: 'número', pagenum: 'número da página' };

function checkScenes(scenes, slides, { limits, report, mode }) {
  const known = new Map(slides.map((s) => [s.id, s]));
  const decimal = (n, digits = 1) => n.toFixed(digits).replace('.', ',');
  for (const scene of scenes) {
    const id = scene.slideId;
    const slide = known.get(id);
    const type = scene.type || slide?.type;
    const elements = list(scene.elements);
    const free = type === 'cover' || type === 'section';
    const titles = elements.filter((e) => e.kind === 'text' && e.role === 'title');
    if (!titles.length) report('R25', 'block', id, 'O slide diagramado não tem marcador de título. Gere o slide de novo.');
    for (const t of titles) {
      if (!free && t.lines > 2) report('R4', 'block', id, `O título ocupa ${t.lines} linhas e o máximo é 2. Encurte a frase.`);
    }
    const firstText = elements.find((e) => e.kind === 'text');
    if (titles.length && firstText !== titles[0]) report('R25', 'warn', id, 'O título não é o primeiro item na ordem de leitura. Leitores de tela vão anunciar outra coisa antes.');

    for (const el of elements) {
      if (el.kind === 'shape') continue;
      const name = el.kind === 'chart' ? 'gráfico' : el.kind === 'table' ? 'tabela' : ROLE_NAME[el.role] || 'texto';
      const sample = el.kind === 'text' ? ` ${quote(elementText(el), 40)}` : '';
      if (el.overflow) report('R21', 'block', id, `O texto não cabe na caixa (${name}${sample}). ${el.kind === 'chart' ? 'Os nomes das categorias são longos demais para este gráfico. Encurte-os no arquivo e envie de novo, use o modo Documento ou, com IA, peça uma tabela em "Pedir ajuste deste slide".' : 'Corte palavras ou divida o slide.'}`);
      if (el.x < -EPS || el.y < -EPS || el.x + el.w > SLIDE_W + EPS || el.y + el.h > SLIDE_H + EPS) report('R21', 'block', id, `Um elemento sai do slide (${name}${sample}). Reduza o conteúdo.`);
      else {
        const furniture = ['footer', 'pagenum', 'source'].includes(el.role);
        // O rótulo de seção fica acima do título, já perto da borda.
        const top = el.role === 'label' ? MARGIN - 0.1 : MARGIN;
        const outside = el.x < MARGIN - EPS || el.x + el.w > SLIDE_W - MARGIN + EPS || (!furniture && (el.y < top - EPS || el.y + el.h > SLIDE_H - MARGIN + EPS));
        if (outside && !free) report('R19', 'warn', id, `Um elemento invade a margem de 0,5 polegada (${name}${sample}).`);
      }

      if (el.kind === 'text' || el.kind === 'table') {
        const role = el.kind === 'table' ? 'table' : el.role;
        const floor = limits.floors[role] ?? limits.floors.label;
        if (typeof el.size === 'number' && el.size < floor - 1e-6) report('R16', 'block', id, `A letra do elemento "${name}" está com ${decimal(el.size, Number.isInteger(el.size) ? 0 : 1)} pt e o mínimo no modo ${mode === 'live' ? 'Ao vivo' : 'Documento'} é ${floor} pt. Corte texto ou divida o slide.`);
      }
      if (el.kind === 'text') {
        const background = el.bg || scene.bg;
        const runs = list(el.paras).flatMap((p) => list(p.runs)).filter((r) => String(r.text ?? '').trim());
        for (const run of runs.length ? runs : [{ color: el.color, bold: el.bold }]) {
          const ratio = contrastRatio(run.color || el.color, background);
          const large = el.size >= 18 || (el.size >= 14 && (run.bold ?? el.bold));
          const needed = large ? 3 : 4.5;
          if (ratio !== null && ratio < needed) {
            report('R18', 'block', id, `O contraste do texto (${name}${sample}) é ${decimal(Math.floor(ratio * 100) / 100, 2)}:1 e o mínimo é ${decimal(needed)}:1. Troque a cor do texto ou do fundo.`);
            break;
          }
        }
      }
      if (el.kind === 'chart') {
        // Grade, eixo e fundo são discretos de propósito: só conta a cor das marcas.
        const marks = Array.isArray(el.colors) || !el.colors ? el.colors : [el.colors.accent, el.colors.series];
        for (const color of new Set(hexColors(marks))) {
          const ratio = contrastRatio(color, scene.bg);
          if (ratio !== null && ratio < 3) report('R18', 'block', id, `Uma cor do gráfico (${color}) tem contraste de ${decimal(Math.floor(ratio * 100) / 100, 2)}:1 com o fundo e o mínimo é 3:1. Escolha uma cor mais forte.`);
        }
        if (!el.data?.series?.length || !el.data?.categories?.length) report('R20', 'block', id, 'O gráfico está vazio. Confira a tabela de origem.');
      }
      if (el.kind === 'chart' && el.axis && !el.axis.visible && Array.isArray(el.labelPoints) && !el.labelPoints.length) report('R14', 'block', id, 'O gráfico não mostra nenhum valor: faltam rótulos e eixo. Reduza as categorias ou as séries.');
      if ((el.kind === 'chart' || el.kind === 'table') && !String(el.alt ?? '').trim()) report('R25', 'block', id, `Falta o texto alternativo do elemento "${name}". Descreva em uma frase o que ele mostra.`);
    }

    const accented = elements.filter((e) => (e.kind === 'chart' && e.highlight) || (e.kind === 'table' && e.highlightRow !== undefined && e.highlightRow !== null && e.highlightRow >= 0)).length;
    if (accented > 1) report('R11', 'warn', id, 'Há mais de um elemento em destaque. Deixe a cor de ênfase só no que prova o título.');

    if (!free && titles[0]) {
      const content = elements.filter((e) => e.kind !== 'shape' && e !== titles[0] && !['footer', 'pagenum', 'source'].includes(e.role));
      if (content.length) {
        const panels = elements.filter((e) => e.kind === 'shape' && e.h > 1 && e.w > 1);
        const inPanel = (e) => panels.some((p) => e.x >= p.x - EPS && e.y >= p.y - EPS && e.x + e.w <= p.x + p.w + EPS && e.y + e.h <= p.y + p.h + EPS);
        const left = Math.min(...content.filter((e) => !inPanel(e)).map((e) => e.x), ...elements.filter((e) => e.group !== undefined && e.kind === 'shape').map((e) => e.x));
        if (Number.isFinite(left) && Math.abs(left - titles[0].x) > 0.25 && content.every((e) => e.x + e.w <= SLIDE_W)) report('R19', 'warn', id, 'O conteúdo não está alinhado à borda do título.');
        for (let i = 0; i < content.length; i++) for (let j = i + 1; j < content.length; j++) {
          const [a, b] = [content[i], content[j]];
          const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (across > 0.05 && down > 0.05) report('R19', 'warn', id, 'Há elementos sobrepostos no slide. Reduza o conteúdo ou divida o slide.');
        }
      }
    }
  }
}
