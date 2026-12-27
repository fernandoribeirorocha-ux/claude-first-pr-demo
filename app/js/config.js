// Constantes do motor de slides: tela, modos, temas e métricas de fonte.
// Módulo puro: não toca em document nem window.

export const SLIDE = { w: 13.333, h: 7.5, margin: 0.6 };

// Tamanhos em pontos. "size" é o alvo, "min" o piso (R16) e "max" até onde o corpo
// pode crescer quando sobra espaço. Abaixo do piso o motor marca overflow, não encolhe.
export const MODES = {
  read: {
    id: 'read',
    name: 'Documento',
    description: 'Para ler sem apresentador: texto completo, letra a partir de 14 pt.',
    title: { size: 24, min: 22, maxLines: 2 },
    body: { size: 16, min: 14, max: 20 },
    label: { size: 12, min: 12 },
    table: { size: 12, min: 12, max: 14, maxRows: 10, maxCols: 6 },
    source: { size: 10, min: 10 },
    hero: { size: 150, min: 48 },
    number: { size: 44, min: 32 },
    callout: { size: 54, min: 28 },
    cover: { size: 50, min: 30, sub: 20, subMin: 16 },
    section: { size: 60, min: 32 },
    maxItems: 6,
    maxSteps: 6,
    words: { target: 100, warn: 150, max: null },
  },
  live: {
    id: 'live',
    name: 'Ao vivo',
    description: 'Para projetar e falar: poucas palavras, letra a partir de 24 pt.',
    title: { size: 32, min: 28, maxLines: 2 },
    body: { size: 28, min: 24, max: 32 },
    label: { size: 20, min: 18 },
    table: { size: 20, min: 18, max: 24, maxRows: 5, maxCols: 4 },
    source: { size: 10, min: 10 },
    hero: { size: 170, min: 66 },
    number: { size: 60, min: 40 },
    callout: { size: 54, min: 36 },
    cover: { size: 54, min: 36, sub: 28, subMin: 24 },
    section: { size: 66, min: 40 },
    maxItems: 4,
    maxSteps: 4,
    words: { target: 20, warn: 40, max: 60 },
  },
};

// Cada tema tem neutros e uma única cor de ênfase. "neutrals" são as cores das séries
// que não provam o título; todas têm pelo menos 3:1 contra o fundo.
export const THEMES = {
  petroleo: {
    id: 'petroleo',
    name: 'Petróleo',
    description: 'Contido, verde-petróleo sobre branco. Serve à maioria dos relatórios.',
    dark: false,
    cover: 'split',
    fonts: { title: 'Calibri', body: 'Calibri' },
    colors: {
      bg: 'FFFFFF', panel: 'EDF2F1', ink: '10211F', text: '2F403E', muted: '566664', rule: 'C5D0CE',
      accent: '00625A', onAccent: 'FFFFFF', onAccentSoft: 'CBE3DF',
      neutrals: ['748482', '43524F', '899795'],
    },
  },
  carmim: {
    id: 'carmim',
    name: 'Carmim',
    description: 'Quente e direto, vermelho profundo com cinzas rosados.',
    dark: false,
    cover: 'band',
    fonts: { title: 'Arial', body: 'Arial' },
    colors: {
      bg: 'FFFFFF', panel: 'F5F0F0', ink: '241A1C', text: '44383B', muted: '6B5C60', rule: 'D8CDCF',
      accent: 'A5143A', onAccent: 'FFFFFF', onAccentSoft: 'F6D5DC',
      neutrals: ['877A7E', '55484C', '9C8F93'],
    },
  },
  grafite: {
    id: 'grafite',
    name: 'Grafite',
    description: 'Sóbrio, títulos em Cambria e azul-tinta. Para conselho, jurídico e finanças.',
    dark: false,
    cover: 'type',
    fonts: { title: 'Cambria', body: 'Calibri' },
    colors: {
      bg: 'FFFFFF', panel: 'F0F2F4', ink: '14181E', text: '333A43', muted: '59616C', rule: 'C9CED5',
      accent: '1D4B86', onAccent: 'FFFFFF', onAccentSoft: 'D3E0F0',
      neutrals: ['767F8B', '474F5A', '8C95A0'],
    },
  },
  palco: {
    id: 'palco',
    name: 'Palco',
    description: 'Fundo escuro para auditório. Escolha só se a sala pedir.',
    dark: true,
    cover: 'stage',
    fonts: { title: 'Arial', body: 'Arial' },
    colors: {
      bg: '11161B', panel: '1E272F', ink: 'F6F8F9', text: 'DDE3E7', muted: 'A6B1BA', rule: '3D4954',
      accent: 'FFB71B', onAccent: '11161B', onAccentSoft: '3B2E0C',
      neutrals: ['8492A0', 'B4BEC7', '667483'],
    },
  },
};

export const DEFAULT_THEME = 'petroleo';
export const DEFAULT_MODE = 'read';

// Paletas do filme: a cor de cada tema, acesa sobre fundo escuro. Não aparecem na lista de temas do arquivo.
const screen = (id, name, bg, panel, muted, rule, accent, soft, neutrals) => ({
  id, name, dark: true, film: true, cover: 'stage', fonts: { title: 'Filme Título', body: 'Filme Texto' },
  colors: { bg, panel, ink: 'F7F9F8', text: 'DCE4E2', muted, rule, accent, onAccent: bg, onAccentSoft: soft, neutrals },
});
export const FILM_THEMES = {
  'filme-petroleo': screen('filme-petroleo', 'Petróleo', '061312', '10211F', '9DB0AD', '35504C', '43D9C0', '0B3B34', ['6F8B87', 'A9BDBA', '58736F']),
  'filme-carmim': screen('filme-carmim', 'Carmim', '14080C', '261218', 'BCA5AB', '5A3A43', 'FF6B86', '471521', ['98787F', 'C7B1B6', '7E5F67']),
  'filme-grafite': screen('filme-grafite', 'Grafite', '080D16', '141C2A', 'A3AEBF', '36445A', '86B4FF', '14305C', ['728199', 'AEBBCD', '5E6D85']),
  'filme-palco': screen('filme-palco', 'Palco', '0B0E12', '1A2129', 'A6B1BA', '3D4954', 'FFB71B', '3B2E0C', ['8492A0', 'B4BEC7', '667483']),
};

// Quadro: papel claro, letra de mão e a cor do tema como marcador.
const paper = (id, accent) => ({
  id, name: 'Quadro', dark: false, film: true, cover: 'stage', board: true, fonts: { title: 'Filme Mão', body: 'Filme Mão' },
  colors: { bg: 'FBF9F3', panel: 'F1EDE1', ink: '1F2A30', text: '37434A', muted: '5F6A70', rule: 'D3CDBD', accent, onAccent: 'FFFFFF', onAccentSoft: 'F1EDE1', neutrals: ['6D777C', '49545A', '8A9296'] },
});
Object.assign(FILM_THEMES, Object.fromEntries([['petroleo', '00695F'], ['carmim', 'A5143A'], ['grafite', '1D4B86'], ['palco', '9A4A00']].map(([id, accent]) => [`quadro-${id}`, paper(`quadro-${id}`, accent)])));

// Lousa: o mesmo desenho à mão, em giz sobre fundo escuro.
const chalk = (id, bg, panel, rule, accent) => ({
  id, name: 'Lousa', dark: true, film: true, cover: 'stage', board: true, fonts: { title: 'Filme Mão', body: 'Filme Mão' },
  colors: { bg, panel, ink: 'F6F4EA', text: 'E4E3D8', muted: 'B4BBB2', rule, accent, onAccent: bg, onAccentSoft: panel, neutrals: ['A9B3AB', 'CBD2CA', '8D988F'] },
});
Object.assign(FILM_THEMES, Object.fromEntries([['petroleo', '1D3A32', '274A40', '4C6B60', 'F7DC6F'], ['carmim', '2E2A2D', '3D373B', '655C62', 'FFA9B8'], ['grafite', '1F2C3F', '2B3B52', '4E6180', 'A5D0FF'], ['palco', '2A2D2B', '383C39', '5F6561', 'FFC766']].map(([id, ...c]) => [`lousa-${id}`, chalk(`lousa-${id}`, ...c)])));

/** Campo de cor que encosta na borda da página: capa, divisória, próximo passo. */
export const isBleed = (el) => el.kind === 'shape' && el.shape === 'rect' && el.y <= 0 && (el.x <= 0 || el.x + el.w >= SLIDE.w - 0.01);

export function getTheme(id) {
  return THEMES[id] || FILM_THEMES[id] || THEMES[DEFAULT_THEME];
}

// Tela de cinema: letra maior que a do documento, sem o limite de palavras do modo Ao vivo.
const FILM_MODE = {
  ...MODES.live, id: 'live', name: 'Filme',
  title: { size: 34, min: 28, maxLines: 2 },
  body: { size: 28, min: 18, max: 34 },
  figure: 15, // dentro de um diagrama a letra pode descer mais: melhor que trocar a figura escolhida
  label: { size: 18, min: 15 },
  table: { size: 20, min: 14, max: 24, maxRows: 10, maxCols: 6 },
  source: { size: 12, min: 11 },
  hero: { size: 210, min: 66 },
  number: { size: 76, min: 40 },
  callout: { size: 72, min: 36 },
  cover: { size: 104, min: 54, sub: 28, subMin: 20 },
  section: { size: 104, min: 54 },
  maxItems: 6,
  maxSteps: 6,
};

export function getMode(id) {
  if (id === 'filme') return FILM_MODE;
  return MODES[id] || MODES[DEFAULT_MODE];
}

function luminance(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Razão de contraste WCAG, sem arredondar.
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Mistura a cor com o fundo; t = 1 devolve a cor, t = 0 o fundo.
export function mix(color, base, t) {
  const c = parseInt(color, 16);
  const b = parseInt(base, 16);
  return [16, 8, 0]
    .map((s) => Math.round(((c >> s) & 255) * t + ((b >> s) & 255) * (1 - t)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

// Altura de linha em múltiplos do corpo e nomes usados pelo navegador.
// Carlito, Liberation Sans e Caladea têm as mesmas larguras das fontes do Office.
export const FONTS = {
  Calibri: { line: 1.2207, ascent: 0.952, css: 'Calibri, Carlito, sans-serif' },
  Arial: { line: 1.1494, ascent: 0.905, css: 'Arial, "Liberation Sans", Arimo, sans-serif' },
  Cambria: { line: 1.1719, ascent: 0.95, css: 'Cambria, Caladea, serif' },
  'Filme Título': { line: 1.12, ascent: 0.96, css: '"Filme Título", "Arial Narrow", Arial, sans-serif' },
  'Filme Mão': { line: 1.36, ascent: 1.02, css: '"Filme Mão", "Comic Sans MS", cursive' },
  'Filme Texto': { line: 1.22, ascent: 1, css: '"Filme Texto", Arial, sans-serif' },
};

// Larguras de avanço em milésimos do corpo, na ordem de METRIC_CHARS. Tê-las aqui
// torna a medida igual no navegador, no celular sem Calibri e no Node.
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
export const METRIC_CHARS = [...range(32, 126), ...range(160, 255), ...'–—‘’“”•…€→←≤≥−™ŒœŠšŽž'];
const widths = (text) => {
  const values = text.split(' ');
  return new Map(METRIC_CHARS.map((ch, i) => [ch, Number(values[i])]));
};

export const FONT_WIDTHS = {
  'Calibri': widths(
    '226 326 401 498 507 715 682 221 303 303 498 498 250 306 252 386 507 507 507 507 507 507 507 507 507 507 268 268 498 498 498 463 ' +
    '894 579 544 533 615 488 459 631 623 252 319 520 420 855 646 662 517 673 543 459 487 642 567 890 519 487 468 307 386 307 498 498 ' +
    '291 479 525 423 525 498 305 471 525 229 239 455 229 799 525 527 525 525 349 391 335 525 452 715 433 453 395 314 460 314 498 226 ' +
    '326 498 507 498 507 498 498 393 834 402 512 498 0 507 394 339 498 336 334 292 550 586 252 307 246 422 512 636 671 675 463 579 ' +
    '579 579 579 579 579 763 533 488 488 488 488 252 252 252 252 625 646 662 662 662 662 662 498 664 642 642 642 642 487 517 527 479 ' +
    '479 479 479 479 479 773 423 498 498 498 498 229 229 229 229 525 525 527 527 527 527 527 498 529 525 525 525 525 453 525 453 498 ' +
    '905 250 250 418 418 498 690 507 905 905 498 498 498 705 867 850 459 391 468 395'),
  'Calibri bold': widths(
    '226 326 438 498 507 729 705 233 312 312 498 498 258 306 267 430 507 507 507 507 507 507 507 507 507 507 276 276 498 498 498 463 ' +
    '898 606 561 529 630 488 459 637 631 267 331 547 423 874 659 676 532 686 563 473 495 653 591 906 551 520 478 325 430 325 498 498 ' +
    '300 494 537 418 537 503 316 474 537 246 255 480 246 813 537 538 537 537 355 399 347 537 473 745 459 474 397 344 475 344 498 226 ' +
    '326 498 507 498 507 498 498 415 834 416 539 498 0 507 390 342 498 338 336 301 563 598 268 303 252 435 539 658 691 702 463 606 ' +
    '606 606 606 606 606 775 529 488 488 488 488 267 267 267 267 639 659 676 676 676 676 676 498 681 653 653 653 653 520 532 555 494 ' +
    '494 494 494 494 494 775 418 503 503 503 503 246 246 246 246 537 537 538 538 538 538 538 498 544 537 537 537 537 474 537 474 498 ' +
    '905 258 258 435 435 498 711 507 905 905 498 498 498 720 874 843 473 399 478 397'),
  'Arial': widths(
    '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 ' +
    '1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 ' +
    '333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 278 ' +
    '333 556 556 556 556 260 556 333 737 370 556 584 0 737 552 400 549 333 333 333 576 537 333 333 333 365 556 834 834 834 611 667 ' +
    '667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 ' +
    '556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 549 611 556 556 556 556 500 556 500 556 ' +
    '1000 222 222 333 333 350 1000 556 1000 1000 549 549 584 1000 1000 944 667 500 611 500'),
  'Arial bold': widths(
    '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 ' +
    '975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 ' +
    '333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 278 ' +
    '333 556 556 556 556 280 556 333 737 370 556 584 0 737 552 400 549 333 333 333 576 556 333 333 333 365 556 834 834 834 611 722 ' +
    '722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 ' +
    '556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 549 611 611 611 611 611 556 611 556 556 ' +
    '1000 278 278 500 500 350 1000 556 1000 1000 549 549 584 1000 1000 944 667 556 611 500'),
  'Cambria': widths(
    '220 286 393 619 506 890 687 237 382 382 427 554 205 329 206 490 517 362 472 461 492 475 470 470 485 478 264 264 554 554 554 422 ' +
    '885 599 579 519 625 540 509 539 696 343 304 630 501 888 693 599 533 599 613 453 557 687 598 889 571 557 507 350 490 350 554 371 ' +
    '151 470 520 421 520 441 313 459 554 277 255 525 271 813 558 480 520 501 396 392 325 546 470 720 483 482 428 387 316 387 712 220 ' +
    '286 441 528 544 609 316 500 261 851 417 491 554 0 851 278 375 554 407 407 151 544 588 106 285 407 428 491 829 867 866 422 599 ' +
    '599 599 599 599 599 866 519 540 540 540 540 343 343 343 343 662 693 599 599 599 599 599 554 653 687 687 687 687 557 574 605 470 ' +
    '470 470 470 470 470 708 421 441 441 441 441 277 277 277 277 530 558 480 480 480 480 480 554 490 546 546 546 546 482 547 482 500 ' +
    '1000 221 221 375 375 443 752 628 783 783 554 554 554 679 929 771 453 392 507 428'),
  'Cambria bold': widths(
    '220 335 422 618 543 976 740 251 408 408 453 592 232 311 230 505 533 458 507 508 553 520 538 494 556 534 280 280 592 592 592 452 ' +
    '921 653 634 551 664 559 534 586 719 358 340 680 541 845 686 647 593 647 640 473 587 695 632 959 616 587 554 368 505 368 592 371 ' +
    '184 525 568 450 570 513 335 508 600 308 297 589 311 891 604 530 573 559 454 444 365 609 519 779 525 521 464 393 320 393 592 220 ' +
    '335 469 556 587 604 320 533 294 851 420 531 592 0 851 311 378 592 437 437 183 605 588 140 285 437 436 531 897 904 970 452 653 ' +
    '653 653 653 653 653 880 551 559 559 559 559 358 358 358 358 709 686 647 647 647 647 647 592 695 695 695 695 695 587 617 677 525 ' +
    '525 525 525 525 525 794 450 513 513 513 513 308 308 308 311 572 604 530 530 530 530 530 592 569 609 609 609 609 521 591 521 500 ' +
    '1000 235 235 398 398 443 772 640 783 783 592 592 592 684 952 848 473 444 554 464'),
};
