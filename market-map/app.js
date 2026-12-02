import { prepareMarket, treemap, upsideColor, upsideTextColor, matches, meetsUpsideThreshold, money, percent } from './model.js';
import {
  discountedCashFlowUpside, discountedCashFlowValue, formatMoney, formatPE,
  getSecurityPE, marketCapDescription,
} from '../market-insights/ranking.js';
import { applyQuotes, fetchMarketData, quoteApiUrl } from '../market-insights/quotes.js';

const $ = (id) => document.getElementById(id);
let market;
let selected;
let buttons = [];
let sectors = [];
let buttonsById = new Map();
let companiesById = new Map();
let minimumUpside = null;

function setMinimumUpside(value, { updateNumber = true } = {}) {
  const slider = $('upside-filter');
  const input = $('upside-minimum');
  const allValue = Number(slider.min);
  const sliderValue = value === null
    ? allValue : Math.round(Math.max(allValue + 1, Math.min(Number(slider.max), value)));
  minimumUpside = value;
  slider.value = String(sliderValue);
  if (updateNumber) input.value = value === null ? '' : String(value);
  input.removeAttribute('aria-invalid');
  $('upside-error').textContent = '';
  $('upside-indicator').textContent = value === null ? 'All' : `≥ ${value > 0 ? '+' : ''}${value}%`;
  const sliderText = sliderValue === allValue ? 'All securities' : `${sliderValue}%`;
  $('upside-filter').setAttribute('aria-valuetext', minimumUpside !== null && minimumUpside !== sliderValue
    ? `${sliderText}; exact minimum set in number field: ${minimumUpside}%` : sliderText);
}

function upsideThreshold() {
  return minimumUpside === null ? null : minimumUpside / 100;
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function updateDetailsViewport() {
  const dialog = $('dialog');
  const viewport = window.visualViewport;
  const zoomed = dialog.open && dialog.classList.contains('fullscreen') && viewport && viewport.scale > 1;
  dialog.classList.toggle('visual-zoomed', Boolean(zoomed));
  dialog.classList.toggle('visual-compact', Boolean(zoomed && viewport.width <= 700));
  dialog.classList.toggle('visual-narrow', Boolean(zoomed && viewport.width < 280));
  if (!zoomed) return;
  dialog.style.setProperty('--viewport-left', `${viewport.offsetLeft}px`);
  dialog.style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
  dialog.style.setProperty('--viewport-width', `${viewport.width}px`);
  dialog.style.setProperty('--viewport-height', `${viewport.height}px`);
}

function showDialog(title, children, fullscreen = false) {
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren(...children);
  $('dialog-body').scrollTop = 0;
  $('dialog').classList.toggle('fullscreen', fullscreen);
  if (!$('dialog').open) $('dialog').showModal();
  updateDetailsViewport();
}

function inspect(company) {
  selected = company;
  $('selected-symbol').textContent = company.symbols.join(' / ');
  $('selected-name').textContent = company.name;
  $('selected-cap').textContent = money(company.marketCap);
  $('selected-upside').textContent = percent(company.upside);
  $('details').disabled = false;
  for (const button of buttons) button.classList.toggle('selected', button.dataset.id === company.id);
}

function clearInspection() {
  selected = undefined;
  $('selected-symbol').textContent = 'Explore the market';
  $('selected-name').textContent = 'Hover, focus, or tap a company';
  $('selected-cap').textContent = '--';
  $('selected-upside').textContent = '--';
  $('details').disabled = true;
  for (const button of buttons) button.classList.remove('selected');
}

function showDetails(company) {
  inspect(company);
  const summary = node('section', undefined, 'detail-summary');
  summary.setAttribute('aria-label', 'Valuation summary');
  for (const [label, value] of [
    ['Company market cap', money(company.marketCap)],
    ['Price', money(company.representative.price)],
    ['Fair value / share (DCF)', money(company.fairValue)],
    ['Implied upside / downside', percent(company.upside)],
  ]) {
    const metric = node('div', undefined, 'detail-metric');
    metric.append(node('span', label, 'eyebrow'), node('strong', value));
    if (label === 'Implied upside / downside') {
      metric.classList.add(company.upside === null ? 'unavailable' : company.upside >= 0 ? 'positive' : 'negative');
    }
    summary.append(metric);
  }

  const factsSection = node('section', undefined, 'detail-section');
  factsSection.setAttribute('aria-label', 'Company details');
  factsSection.append(node('h3', 'Company details'));
  const facts = node('dl', undefined, 'detail-facts');
  for (const [label, value] of [
    ['Tickers', company.symbols.join(' / ')],
    ['Sector', company.sector],
    ['Share of mapped market', company.marketCap ? percent(company.marketCap / market.total) : 'Unavailable'],
    ['Representative ticker', company.id],
    ['Quote as of', company.representative.quote_at
      ? new Date(company.representative.quote_at).toLocaleString() : 'No live quote available'],
    ['Net income (TTM)', formatMoney(company.representative.net_income)],
    ['P/E ratio (TTM)', formatPE(getSecurityPE(company.representative))],
  ]) {
    const fact = node('div');
    fact.append(node('dt', label), node('dd', value));
    facts.append(fact);
  }
  factsSection.append(facts);
  const content = [
    summary,
    factsSection,
    node('p', 'Fair value is an earnings-based DCF estimate using fixed growth and discount assumptions, not a price forecast.', 'detail-note'),
    node('p', marketCapDescription(company.representative), 'detail-note'),
  ];
  if (company.classes.length > 1) {
    content.push(node('h3', 'Share classes'));
    content.push(node('p', 'Share classes are combined to avoid counting the company twice. Area and color use the first listed class with a market cap, matching Market Insights. These are company-wide caps, not separate share-class valuations.', 'detail-note'));
    for (const stock of company.classes) {
      const classDetails = node('p', undefined, 'detail-note');
      classDetails.append(
        node('strong', stock.symbol),
        document.createTextNode(`  Price ${money(stock.price)} · Net income (TTM) ${formatMoney(stock.net_income)} · P/E ${formatPE(getSecurityPE(stock))} · DCF ${money(discountedCashFlowValue(stock))} · Implied upside ${percent(discountedCashFlowUpside(stock))}`),
      );
      content.push(classDetails);
    }
  }
  if (company.upside === null) content.push(node('p', 'DCF is unavailable when earnings are non-positive or earnings, price, or market cap are missing. No upside or downside is assumed.', 'detail-note'));
  const link = node('a', 'Open in Market Insights');
  link.className = 'detail-link';
  link.href = `../market-insights/#symbol=${encodeURIComponent(company.id)}`;
  content.push(link);
  showDialog(company.name, content, true);
}

function renderLayout() {
  if (!market) return;
  const { width, height } = $('tiles').getBoundingClientRect();
  const sectorLayout = treemap(sectors, width, height);
  for (const sectorTile of sectorLayout) {
    const region = sectorTile.company.region;
    Object.assign(region.style, {
      left: `${sectorTile.x}px`, top: `${sectorTile.y}px`,
      width: `${sectorTile.width}px`, height: `${sectorTile.height}px`,
    });
    const companyLayout = treemap(sectorTile.company.companies, sectorTile.width, sectorTile.height);
    for (const tile of companyLayout) {
      const button = buttonsById.get(tile.company.id);
      Object.assign(button.style, {
        left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.width}px`, height: `${tile.height}px`,
      });
      const textLength = Math.max(tile.company.symbols.join(' / ').length, money(tile.company.marketCap).length, percent(tile.company.upside).length);
      const fontSize = Math.max(1, Math.min(28, (tile.width - 3) / (textLength * .67), (tile.height - 3) / 3.8));
      button.style.fontSize = `${fontSize}px`;
      button.style.gap = fontSize < 8 ? '0' : '2px';
    }
  }
}

function search() {
  if (!market) return;
  const query = $('search').value;
  const threshold = upsideThreshold();
  const found = market.companies.filter((company) => meetsUpsideThreshold(company, threshold) && matches(company, query));
  $('matches').textContent = query.trim() ? `${found.length} found` : '';
  for (const button of buttons) {
    const company = companiesById.get(button.dataset.id);
    const match = matches(company, query);
    button.classList.toggle('dim', !match);
    button.classList.toggle('match', Boolean(query.trim()) && match);
  }
  if (query.trim() && found.length) inspect(found[0]);
  return found;
}

function renderTiles() {
  const threshold = upsideThreshold();
  const mapped = market.mapped.filter((company) => meetsUpsideThreshold(company, threshold));
  $('message').hidden = mapped.length > 0;
  if (!mapped.length) {
    $('message').textContent = market.mapped.length
      ? 'No securities meet the minimum implied upside.'
      : 'No market caps are available. Open coverage to explore all companies.';
  }
  buttons = mapped.map((company) => {
    const button = node('button', undefined, 'tile');
    button.dataset.scaledControl = '';
    button.type = 'button';
    button.dataset.id = company.id;
    button.style.background = upsideColor(company.upside);
    button.classList.toggle('dark', upsideTextColor(company.upside) === '#ffffff');
    const description = `${company.symbols.join(' / ')}: ${company.name}. Market cap ${money(company.marketCap)}. Implied upside ${percent(company.upside)}.`;
    button.setAttribute('aria-label', description);
    button.title = description;
    button.append(node('strong', company.symbols.join(' / ')), node('span', money(company.marketCap)), node('span', percent(company.upside)));
    button.addEventListener('pointerenter', () => inspect(company));
    button.addEventListener('focus', () => inspect(company));
    button.addEventListener('click', () => showDetails(company));
    return button;
  });
  buttonsById = new Map(buttons.map((button) => [button.dataset.id, button]));
  const grouped = new Map();
  for (const company of mapped) {
    if (!grouped.has(company.sector)) grouped.set(company.sector, []);
    grouped.get(company.sector).push(company);
  }
  sectors = [...grouped].map(([name, companies]) => ({
    name,
    companies,
    marketCap: companies.reduce((sum, company) => sum + company.marketCap, 0),
    region: node('div', undefined, 'sector-region'),
  })).sort((a, b) => b.marketCap - a.marketCap || a.name.localeCompare(b.name));
  for (const sector of sectors) {
    sector.region.setAttribute('role', 'group');
    sector.region.setAttribute('aria-label', `${sector.name} sector`);
    const label = node('span', sector.name, 'sector-label');
    const tiles = node('div', undefined, 'sector-tiles');
    tiles.append(...sector.companies.map((company) => buttonsById.get(company.id)));
    sector.region.append(label, tiles);
  }
  $('tiles').replaceChildren(...sectors.map((sector) => sector.region));
  renderLayout();
  if (selected && !meetsUpsideThreshold(selected, threshold)) clearInspection();
  else if (selected) inspect(selected);
  search();
}

function render() {
  companiesById = new Map(market.companies.map((company) => [company.id, company]));
  $('total').textContent = money(market.total);
  $('count').textContent = `${market.companies.length} / ${market.stockCount}`;
  $('date').textContent = market.quoteAsOf
    ? new Date(market.quoteAsOf).toLocaleString()
    : market.liveOnly ? 'No live data' : `Close ${market.priceDate || 'unknown'}`;
  $('coverage').textContent = `${market.mapped.length} mapped${market.missing.length ? ` / ${market.missing.length} missing cap` : ' / full coverage'}`;
  $('coverage').disabled = false;
  $('search').disabled = false;
  $('upside-filter').disabled = false;
  $('upside-minimum').disabled = false;
  renderTiles();
  const warnings = [];
  if (market.missing.length) warnings.push(`${market.missing.length} ${market.missing.length === 1 ? 'company is missing a market cap' : 'companies are missing market caps'} and excluded from the map and total. See coverage.`);
  const dataDate = market.quoteAsOf;
  const age = Date.now() - Date.parse(dataDate);
  if (!Number.isFinite(age)) warnings.push('Latest market data date is unavailable.');
  else if (age > 4 * 86400000) warnings.push('Latest market data is over four days old.');
  if (market.quoteErrors?.length) {
    warnings.push(`Live market data is incomplete (${market.quoteCount}/${market.stockCount} current quotes). Snapshot prices and caps are not used; unavailable live values are excluded.`);
    console.error('Market Map live market data incomplete:', market.quoteErrors);
  } else if (market.quoteCount !== undefined) {
    warnings.push(`Current quotes for ${market.quoteCount}/${market.stockCount} tickers; quotes may be delayed.`);
  }
  $('status').textContent = warnings.join(' ');
}

function clearMarketDisplay() {
  market = undefined;
  selected = undefined;
  buttons = [];
  sectors = [];
  buttonsById = new Map();
  companiesById = new Map();
  $('total').textContent = '--';
  $('count').textContent = '--';
  $('date').textContent = '--';
  $('coverage').textContent = 'Refreshing live data...';
  $('coverage').disabled = true;
  $('search').value = '';
  $('search').disabled = true;
  setMinimumUpside(null);
  $('upside-filter').disabled = true;
  $('upside-minimum').disabled = true;
  $('matches').textContent = '';
  $('tiles').replaceChildren();
  $('message').textContent = 'Loading the latest live market data...';
  $('message').hidden = false;
  $('status').textContent = '';
  clearInspection();
}

function clearSnapshotMarketValues(securities) {
  return securities.map((security) => ({
    ...security,
    price: null,
    price_date: null,
    quote_at: null,
    market_cap: null,
    market_cap_as_of: null,
    market_cap_stale: false,
    pe: null,
    snapshot_price: null,
    snapshot_market_cap: null,
    snapshot_pe: null,
    valuation_market_cap: null,
    valuation_price: null,
  }));
}

async function load() {
  clearMarketDisplay();
  $('refresh').disabled = true;
  $('refresh').textContent = 'Loading...';
  $('map').setAttribute('aria-busy', 'true');
  try {
    const response = await fetch('../market-insights/data.json', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Snapshot request returned HTTP ${response.status}.`);
    const snapshot = await response.json();
    snapshot.securities = clearSnapshotMarketValues(snapshot.securities);
    try {
      const symbols = snapshot.securities.filter((security) => security.asset_type !== 'fund')
        .map((security) => security.symbol.replace(/\./g, '-'));
      const { quotes, marketCaps, marketCapAsOf, errors } = await fetchMarketData(symbols, {
        url: quoteApiUrl(location.hostname),
        cacheBust: `${Date.now()}-${Math.random()}`,
      });
      snapshot.securities = applyQuotes(snapshot.securities, quotes, marketCaps, marketCapAsOf);
      market = prepareMarket(snapshot);
      const returnedQuotes = new Map(quotes.map((quote) => [quote.symbol, quote]));
      const currentQuotes = snapshot.securities.flatMap((security) => {
        const quote = returnedQuotes.get(security.symbol.replace(/\./g, '-'));
        return quote && security.quote_at === quote.timestamp ? [quote] : [];
      });
      market.quoteCount = currentQuotes.length;
      market.quoteAsOf = currentQuotes.reduce((latest, quote) =>
        !latest || Date.parse(quote.timestamp) > Date.parse(latest) ? quote.timestamp : latest, null);
      market.quoteErrors = errors;
      render();
    } catch (error) {
      console.error('Market Map live market data load failed:', error);
      market = prepareMarket(snapshot);
      market.quoteCount = 0;
      market.quoteErrors = [error.message];
      render();
    }
  } catch (error) {
    console.error('Market Map snapshot load failed:', error);
    const text = `Unable to load constituent and fundamentals data: ${error.message}`;
    $('message').replaceChildren(node('span', text), node('span', 'Live market values were not loaded. Use Refresh to retry.'));
    $('coverage').textContent = 'Data unavailable';
  } finally {
    $('refresh').disabled = false;
    $('refresh').textContent = 'Refresh';
    $('map').setAttribute('aria-busy', 'false');
  }
}

$('search').addEventListener('input', search);
$('upside-filter').addEventListener('input', () => {
  const slider = $('upside-filter');
  const value = Number(slider.value);
  setMinimumUpside(value === Number(slider.min) ? null : value);
  if (market) renderTiles();
});
$('upside-minimum').addEventListener('input', () => {
  const input = $('upside-minimum');
  if (input.validity.badInput || (input.value !== '' && !Number.isFinite(input.valueAsNumber))) {
    input.setAttribute('aria-invalid', 'true');
    $('upside-error').textContent = 'Enter a valid percentage or clear the field for all securities.';
    return;
  }
  setMinimumUpside(input.value === '' ? null : input.valueAsNumber, { updateNumber: false });
  if (market) renderTiles();
});
$('map').addEventListener('pointerleave', () => {
  if (!$('map').contains(document.activeElement)) clearInspection();
});
document.addEventListener('click', (event) => {
  if (!$('map').contains(event.target)) clearInspection();
});
$('search').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    const found = search();
    if (found?.length) showDetails(found[0]);
  }
});
$('refresh').addEventListener('click', load);
$('details').addEventListener('click', () => { if (selected) showDetails(selected); });
$('dialog').addEventListener('click', (event) => { if (event.target === $('dialog')) $('dialog').close(); });
$('dialog').addEventListener('close', updateDetailsViewport);
window.visualViewport?.addEventListener('resize', updateDetailsViewport);
window.visualViewport?.addEventListener('scroll', updateDetailsViewport);
$('coverage').addEventListener('click', () => {
  const content = [
    node('p', `${market.stockCount} constituent tickers across ${market.companies.length} companies. ${market.mapped.length} companies have a usable market cap. Funds are excluded. Multi-class companies appear once.`),
    node('p', `Latest live market data: ${market.quoteAsOf ? new Date(market.quoteAsOf).toLocaleString() : 'unavailable'}. Prices and market caps are fetched on load and refresh; published snapshot valuations are not used. Constituents and earnings fundamentals come from the published dataset.`),
  ];
  if (market.missing.length) content.push(node('h3', 'Missing market caps'), node('p', 'These stocks remain searchable, but cannot be assigned a truthful area and are excluded from the mapped total.'));
  for (const company of market.missing) {
    const button = node('button', `${company.symbols.join(' / ')} - ${company.name}`, 'company-option');
    button.addEventListener('click', () => showDetails(company));
    content.push(button);
  }
  showDialog('Market coverage', content);
});
$('about').addEventListener('click', () => {
  showDialog('One market. Every company.', [
    node('p', 'Companies are grouped into sector rectangles sized by their combined market cap. Within each sector, every company rectangle is proportional to its market cap. Use the minimum implied upside slider or enter a percentage to filter and resize the map; clear the field or select All to include unavailable valuations. Search highlights matches within the filter without changing any area. Tiny labels scale down to preserve truthful proportions: hover or focus for the bottom readout, tap for full details, or search and press Enter.'),
    node('p', 'Green means positive implied upside; red means negative upside (downside). Larger magnitudes are progressively darker and more saturated. Gray means DCF is unavailable; zero upside is neutral. The color scale continues beyond +/-100% and does not cap extreme values.'),
    node('p', 'Implied upside = (DCF value - price) / price. The shared Market Insights model projects positive TTM net income for five years, caps earnings growth at +/-5%, discounts at 10%, and uses 2.5% terminal growth. Shares are estimated from market cap / price.'),
    node('p', 'This simplified earnings-based DCF is not a full free-cash-flow valuation, analyst target, or investment recommendation. Company-wide caps are counted once by SEC CIK; combined tiles list every constituent share class.'),
    node('p', 'Sources: S&P 500 constituents from datasets/s-and-p-500-companies, current Yahoo Finance regular-session quotes and Nasdaq market caps, and SEC EDGAR earnings via the Market Insights dataset. Quotes may be delayed. Snapshot prices and market caps are never used. No synthetic data or estimated tile areas.'),
  ]);
});
new ResizeObserver(renderLayout).observe($('tiles'));
load();
