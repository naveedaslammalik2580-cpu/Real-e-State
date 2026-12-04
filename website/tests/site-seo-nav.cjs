// Consolidated website shell, SEO, navigation, branding, homepage & editorial guards.
// Covers checks previously split across h1, w4, w5a, w6, w7 (site-wide),
// w8 (menus/headers/SEO/site.js), brand-accessibility, and about-editorial.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { distRoot, readDist, htmlPages, loadRegistry, Element } = require('./helpers/site-helpers.cjs');

const root = distRoot();
const read = (file) => readDist(root, file);
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

let passed = 0;
function check(name, value) { assert(value, name); passed++; }
function equal(name, actual, expected) { assert.deepEqual(actual, expected, name); passed++; }

const registry = loadRegistry(root);
const published = registry.filter((t) => t.status === 'published');

// ---------------------------------------------------------------------------
// 1. Homepage: registry alignment, search/filter, sections, FAQ & home CSS
// ---------------------------------------------------------------------------
const homeHtml = read('index.html');
const homeCss = read('assets/home.css');
check('homepage hero search bar & popular pills', homeHtml.includes('id="home-search-form"') && homeHtml.includes('id="home-search"') && homeHtml.includes('id="home-search-results"') && homeHtml.includes('href="mortgage-calculator/"'));

function renderHomeSearch(tools) {
  const ids = { 'home-search': new Element(), 'home-search-results': new Element(), 'home-search-status': new Element(), 'home-search-form': new Element() };
  let assignedUrl = null;
  const ctx = {
    window: { realEstateTools: tools, location: { assign: (u) => { assignedUrl = u; } } },
    document: { getElementById: (id) => ids[id], createElement: () => new Element() },
  };
  vm.runInNewContext(read('assets/tool-search.js'), ctx);
  vm.runInNewContext(read('assets/home.js'), ctx);
  return { ids, getAssignedUrl: () => assignedUrl };
}

equal('homepage search collapsed when empty', renderHomeSearch([...registry, { slug: 'draft', status: 'draft', publicUrl: 'draft/' }]).ids['home-search-results'].hidden, true);
equal('homepage empty registry', renderHomeSearch([]).ids['home-search-status'].textContent, 'No tools are published yet.');
equal('homepage undefined registry', renderHomeSearch(undefined).ids['home-search-results'].children.length, 0);

const liveHome = renderHomeSearch([...registry, { slug: 'draft', title: 'Hidden draft', status: 'draft', publicUrl: 'draft/' }]);
const hSearch = liveHome.ids['home-search'];
const hResults = liveHome.ids['home-search-results'];
const hStatus = liveHome.ids['home-search-status'];
for (const [q, expectedHrefs, expectedStatus] of [
  [' MORTGAGE ', ['mortgage-calculator/'], null],
  ['transaction fees', ['commission-calculator/'], null],
  ['draft', null, '0 tools found'],
  ['', null, '16 tools available'],
  ['Finance & numbers', null, '16 tools found'],
  ['NOI', ['cap-rate-calculator/', 'commercial-real-estate-calculator/', 'noi-calculator/'], null],
  ['cgt', ['capital-gains-tax-calculator/'], null],
  ['net operating', ['cap-rate-calculator/', 'noi-calculator/'], null],
  ['vacancy', ['cap-rate-calculator/', 'rental-yield-calculator/', 'noi-calculator/'], null],
  ['mort', ['mortgage-calculator/'], null],
  ['how much house', ['down-payment-calculator/', 'home-affordability-calculator/'], null],
]) {
  hSearch.value = q;
  hSearch.fire('input');
  if (expectedHrefs) equal(`homepage search "${q}"`, hResults.children.map((c) => c.href), expectedHrefs);
  if (expectedStatus) equal(`homepage status "${q}"`, hStatus.textContent, expectedStatus);
}
hSearch.value = 'cap rate';
liveHome.ids['home-search-form'].fire('submit', { preventDefault() {} });
equal('homepage search submit jumps to top match', liveHome.getAssignedUrl(), 'cap-rate-calculator/');

const howSection = homeHtml.match(/<section class="section home-how"[\s\S]*?<\/section>/)[0];
check('homepage how steps heading', howSection.includes('From numbers to clarity in seconds.'));
equal('homepage how 3 steps', (howSection.match(/<li>/g) || []).length, 3);
for (const title of ['Choose a Tool', 'Enter Your Details', 'Understand Your Results']) check(`homepage step ${title}`, howSection.includes(`<h3>${title}</h3>`));
check('homepage how links tools & resources', howSection.includes('href="tools/"') && howSection.includes('href="resources/"'));
check('homepage CSS step layout', homeCss.includes('.home .home-how-steps {display:grid;grid-template-columns:repeat(3,minmax(0,1fr))') && homeCss.includes('@media(max-width:760px){.home .home-how-steps {grid-template-columns:minmax(0,1fr)'));
check('homepage no large calculator card grid', !homeHtml.includes('class="home-tool-grid"'));
check('homepage product overview', homeHtml.includes('class="home-product-overview"'));
check('homepage no screenshot placeholders', !/Screenshot placeholder|Genuine preview pending|home-screenshot/.test(homeHtml));
check('homepage 16-tool copy & FAQ', homeHtml.includes('All 16 calculators are ready to use') && homeHtml.includes('All 16 calculators are free to use') && homeHtml.includes('plus property tax, homeowners insurance, HOA dues and PMI'));
equal('homepage sections order', [...homeHtml.matchAll(/<section class="([^"]+)"/g)].map((m) => m[1]), ['home-hero', 'section home-use-cases', 'section home-how', 'home-product', 'section home-benefits-section', 'section home-faq', 'home-closing']);
const caseLinks = [...homeHtml.match(/<section class="section home-use-cases"[\s\S]*?<\/section>/)[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
const publishedUrls = Array.from(published, (t) => t.publicUrl);
equal('homepage 3 curated use-cases', caseLinks.length, 3);
for (const l of caseLinks) check(`homepage use-case valid: ${l}`, publishedUrls.includes(l));
const homeFaq = homeHtml.match(/<section class="section home-faq"[\s\S]*?<\/section>/)[0];
equal('homepage 4 FAQ details', (homeFaq.match(/<details>/g) || []).length, 4);
check('homepage FAQ accurate scope', homeFaq.includes('excludes taxes') && homeFaq.includes('No account or signup is required'));
for (const cap of ['Automatic follow-ups', 'Sent from your own mailbox', 'Nothing slips', 'Your data, exportable']) check(`homepage capability ${cap}`, homeHtml.includes(`<strong class="home-feature-title">${cap}</strong>`));
for (const w of [1000, 760, 540]) check(`home CSS breakpoint ${w}px`, homeCss.includes(`max-width:${w}px`));
check('home CSS touch & menu safeguards', homeCss.includes('grid-template-columns:minmax(0,1fr)') && homeCss.includes('min-height:48px') && homeCss.includes('max-height:calc(100dvh - 68px);overflow-y:auto'));
check('home script order', homeHtml.indexOf('assets/tool-registry.js') < homeHtml.indexOf('assets/home.js'));

// ---------------------------------------------------------------------------
// 2. Shared Brand, Navigation, Footer, Pre-launch Guards & Frozen Hashes
// ---------------------------------------------------------------------------
const allHtmlFiles = htmlPages(root);
equal('expected 31 website pages', allHtmlFiles.length, 31);

const BANNED_LAUNCH = [
  'Working name, brand pending', 'Before launch', 'will be finalized before public launch',
  'Connect support email, app login, pricing and approved legal policies',
  'currently published Commission and Mortgage', 'current Commission and Mortgage',
  'The mortgage estimate excludes taxes, insurance', 'free Commission and Mortgage calculators, with clear inputs',
  'Follow-up Plans',
];
const brandLabel = 'Every Real Estate Calculator Tools · Software · Guides, homepage';

for (const file of allHtmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const label = path.relative(root, file);
  for (const phrase of BANNED_LAUNCH) check(`${label}: stale wording absent (${phrase.slice(0, 28)})`, !html.includes(phrase));
  const rawFooter = html.match(/<footer class="footer">[\s\S]*?<\/footer>/)?.[0] || '';
  check(`${label}: footer present`, Boolean(rawFooter));
  const footer = rawFooter.replace(/\s+/g, ' ');
  check(`${label}: approved footer copy`, footer.includes('Practical tools for everyday decisions. RealtorCRM for the relationships behind them.') && footer.includes('Tools for the work behind every property.') && footer.includes('Explore the CRM'));
  const brandLinks = Array.from(html.matchAll(/<a\b[^>]*class="brand"[^>]*>[\s\S]*?<\/a>/g), (m) => m[0]);
  equal(`${label}: 2 brand links`, brandLinks.length, 2);
  for (const link of brandLinks) {
    check(`${label}: static brand aria-label`, link.includes(`aria-label="${brandLabel}"`));
    check(`${label}: visible tagline preserved`, /Every Real Estate Calculator<\/span>\s+<em>Tools/.test(link) && /<em>Tools (?:·|&middot;) Software (?:·|&middot;) Guides<\/em>/.test(link) && !/<(?:em|span)[^>]*aria-hidden="true"[^>]*>Tools/.test(link));
  }
}

check('roi CSS retains mobile-overflow guard', /\.calculator-layout > \* \{ min-width: 0; \}/.test(read('roi-calculator/calculator.css')));

for (const tagline of ['Tools · Software · Guides', 'Tools & Guides', '']) {
  const brandNodes = [{}, {}];
  const link = { querySelector() { return tagline ? { textContent: tagline } : null; }, setAttribute(k, v) { this[k] = v; } };
  const doc = { title: 'About | Every Real Estate Calculator', querySelectorAll: (s) => (s === '[data-brand-name]' ? brandNodes : s === '.brand[aria-label]' ? [link] : []) };
  const config = read('assets/site-config.js').replace("brandName: 'Every Real Estate Calculator'", "brandName: 'Configured Brand'");
  vm.runInNewContext(config, { window: {}, document: doc });
  check(`configured brand update (${tagline || 'empty'})`, brandNodes.every((n) => n.textContent === 'Configured Brand'));
  equal(`configured brand aria-label (${tagline || 'empty'})`, link['aria-label'], `${['Configured Brand', tagline].filter(Boolean).join(' ')}, homepage`);
  equal(`configured title (${tagline || 'empty'})`, doc.title, 'About | Configured Brand');
}

function luminance(hex) {
  const rgb = hex.match(/\w\w/g).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return rgb.reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const themeCss = read('assets/theme.css');
const hdrHex = themeCss.match(/\.brand-name em\s*\{[^}]*color:#([a-f0-9]{6})/i)[1];
const ftrHex = themeCss.match(/\.footer-top \.brand-name em\s*\{[^}]*color:#([a-f0-9]{6})/i)[1];
check('header tagline WCAG AA >= 4.5', contrast(hdrHex, 'FFFFFF') >= 4.5);
check('footer tagline WCAG AA >= 4.5', contrast(ftrHex, '102131') >= 4.5);
for (const tok of ["--font-body:'Inter'", "--font-display:'Source Serif 4'", '--paper:#F6F5F0', '--navy:#102131', '--teal:#0F766E', '--gold:#C49B52']) {
  check(`theme token ${tok}`, themeCss.includes(tok));
}

// ---------------------------------------------------------------------------
// 3. Shared Structure, IDs, Contact Validation, Metadata, Headers & Menu JS
// ---------------------------------------------------------------------------
const CORE_16 = [
  'index.html', 'resources/index.html', 'contact/index.html', 'about/index.html',
  'real-estate-crm/index.html', 'tools/index.html',
  'commission-calculator/index.html', 'mortgage-calculator/index.html',
  'home-affordability-calculator/index.html', 'rent-vs-buy-calculator/index.html',
  'cap-rate-calculator/index.html', 'bridge-loan-calculator/index.html',
  'property-investment-calculator/index.html', 'capital-gains-tax-calculator/index.html',
  'roi-calculator/index.html', 'noi-calculator/index.html',
];
check('no breadcrumb CSS left in shared stylesheets', !/\.crumb\b|breadcrumb|BreadcrumbList|itemListElement/i.test(read('assets/site.css') + themeCss + read('assets/tools.css')));

for (const file of CORE_16) {
  const html = read(file);
  equal(`${file}: 1 H1`, (html.match(/<h1\b/g) || []).length, 1);
  check(`${file}: no breadcrumbs`, !/<div class="crumb"|breadcrumb|BreadcrumbList|itemListElement/i.test(html));
  check(`${file}: viewport & site-config`, html.includes('name="viewport"') && html.includes('assets/site-config.js'));
  for (const tag of ['header', 'footer']) check(`${file}: ${tag} links about/`, new RegExp(`<${tag}[\\s\\S]*?href="[^"]*about/"[\\s\\S]*?</${tag}>`).test(html));
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  equal(`${file}: unique IDs`, new Set(ids).size, ids.length);
  for (const ref of html.matchAll(/(?:aria-describedby|aria-labelledby|aria-controls|for)="([^"]+)"/g)) {
    for (const id of ref[1].split(' ')) check(`${file}: valid ref #${id}`, ids.includes(id));
  }
}

const SEO_PAGES = [
  'index.html', 'tools/index.html', 'real-estate-crm/index.html', 'about/index.html',
  'resources/index.html', 'contact/index.html',
  ...published.map((t) => `${t.publicUrl}index.html`),
];
const seenTitles = new Set();
const seenDescs = new Set();
const expectedTitles = new Map([
  ['index.html', 'Every Real Estate Calculator | Tools &amp; Guides'],
  ['real-estate-crm/index.html', 'RealtorCRM | CRM for Real Estate Agents'],
  ['about/index.html', 'Free real estate calculators | Every Real Estate Calculator'],
  ['contact/index.html', 'Contact | Every Real Estate Calculator'],
  ['resources/index.html', 'Resources | Every Real Estate Calculator'],
  ['tools/index.html', 'Free Real Estate Calculators | 16 Online Tools'],
  ['down-payment-calculator/index.html', 'Down Payment Calculator: Cash to Close, PMI &amp; Tiers'],
]);

for (const page of SEO_PAGES) {
  const html = read(page).replaceAll('&#38;', '&amp;');
  const title = [...html.matchAll(/<title>([^<]+)<\/title>/g)];
  const desc = [...html.matchAll(/<meta name="description" content="([^"]+)">/g)];
  equal(`${page}: 1 title`, title.length, 1);
  equal(`${page}: 1 description`, desc.length, 1);
  check(`${page}: unique title`, !seenTitles.has(title[0][1])); seenTitles.add(title[0][1]);
  check(`${page}: unique description`, !seenDescs.has(desc[0][1])); seenDescs.add(desc[0][1]);
  if (expectedTitles.has(page)) equal(`${page}: approved title`, title[0][1], expectedTitles.get(page));
  else check(`${page}: calculator title suffix`, / Calculator \| Every Real Estate Calculator$/.test(title[0][1]));
  for (const key of ['og:title', 'twitter:title']) check(`${page}: ${key}`, html.includes(`content="${title[0][1]}"`));
  for (const key of ['og:description', 'twitter:description']) check(`${page}: ${key}`, html.includes(`="${key}" content="${desc[0][1]}"`));
  check(`${page}: canonical & og:url & lang`, html.includes('rel="canonical" href="https://everyrealestatecalculator.com') && html.includes('property="og:url" content="https://everyrealestatecalculator.com') && html.includes('<html lang="en">') && html.includes('class="skip-link" href="#main"'));
  let prev = 0; let h1c = 0;
  for (const h of html.matchAll(/<h([1-6])\b/g)) {
    const lvl = Number(h[1]);
    check(`${page}: no skipped heading (${prev}->${lvl})`, lvl <= prev + 1);
    prev = lvl; if (lvl === 1) h1c++;
  }
  equal(`${page}: 1 heading level-1`, h1c, 1);
  for (const s of html.matchAll(/<script\b[^>]*src="[^"]+"[^>]*>/g)) check(`${page}: deferred script`, /\bdefer\b/.test(s[0]));
  const hdr = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const navCrm = [...hdr.matchAll(/<a [^>]*>RealtorCRM<\/a>/g)];
  equal(`${page}: header RealtorCRM nav link`, navCrm.length, 1);
  check(`${page}: RealtorCRM nav targets details page`, !navCrm[0][0].includes('data-crm-link') && /href="((?:\.\.\/)*real-estate-crm\/)"/.test(navCrm[0][0]));
  equal(`${page}: 2 Sign in CTAs`, [...hdr.matchAll(/<a [^>]*data-crm-link="login"[^>]*>\s*Sign in to RealtorCRM/g)].length, 2);
}

check('sitemap & robots present', fs.existsSync(path.join(root, 'sitemap.xml')) && fs.existsSync(path.join(root, 'robots.txt')));
check('privacy & terms published', fs.existsSync(path.join(root, 'privacy-policy', 'index.html')) && fs.existsSync(path.join(root, 'terms', 'index.html')));

// Contact page interactive validation & live support email
const contactHtml = read('contact/index.html');
check('contact live support email', contactHtml.includes('mailto:support@everyrealestatecalculator.com') && contactHtml.includes('Send us a message') && contactHtml.includes('Message summary') && !/<form[^>]*action=/.test(contactHtml) && !contactHtml.includes('onsubmit'));
const cIds = Object.fromEntries(['enquiry-form', 'prepare-enquiry', 'enquiry-draft', 'draft-output', 'enquiry-status', 'enquiry-topic', 'enquiry-name', 'enquiry-email', 'enquiry-message'].map((id) => [id, Object.assign(new Element(), { disabled: true, hidden: true })]));
let formValid = true;
cIds['enquiry-form'].reportValidity = () => formValid;
vm.runInNewContext(read('assets/contact.js'), { document: { getElementById: (id) => cIds[id] } });
equal('contact prepare-enquiry enabled by JS', cIds['prepare-enquiry'].disabled, false);
const contactSubmit = { prevented: false, preventDefault() { this.prevented = true; } };
cIds['enquiry-form'].fire('submit', contactSubmit);
check('contact submit prevented', contactSubmit.prevented);
cIds['enquiry-topic'].value = 'Tool question or issue';
cIds['enquiry-message'].value = '   ';
cIds['prepare-enquiry'].fire('click');
check('contact blanks rejected', cIds['enquiry-message'].focused && cIds['draft-output'].hidden === true);
cIds['enquiry-message'].value = 'Test <script>not executable</script>';
formValid = true;
cIds['enquiry-name'].value = 'Example';
cIds['enquiry-email'].value = 'example@example.invalid';
cIds['prepare-enquiry'].fire('click');
check('contact draft populated', cIds['draft-output'].hidden === false && cIds['enquiry-draft'].value.includes('<script>not executable</script>') && cIds['enquiry-draft'].value.includes('Reply email: example@example.invalid'));
cIds['enquiry-form'].fire('input');
check('contact draft clears on edit', cIds['enquiry-draft'].value === '' && cIds['draft-output'].hidden === true);

// RealtorCRM landing page & About editorial page
const crmHtml = read('real-estate-crm/index.html');
check('realtorcrm early access & screenshots', crmHtml.includes('Free during early access') && crmHtml.includes('RealtorCRM is free during early access') && crmHtml.includes('crm-leads-contacts.webp') && crmHtml.includes('crm-followup-automation.webp') && !crmHtml.includes('RealtorCRM Product Demo') && !crmHtml.includes('Add your product video or screenshots here'));
check('realtorcrm CTAs & structure', crmHtml.includes('REALTORCRM · BUILT FOR REAL ESTATE AGENTS') && crmHtml.includes('rc-media-frame') && [...crmHtml.matchAll(/data-crm-link="signup"[^>]*>Get Started with RealtorCRM/g)].length === 2);

const aboutHtml = read('about/index.html');
const aboutMain = aboutHtml.match(/<main\b[\s\S]*?<\/main>/)[0];
equal('about 1 H1', aboutMain.match(/<h1\b/g).length, 1);
equal('about 6 sections', aboutMain.match(/<section\b/g).length, 6);
equal('about 4 audience rows', (aboutMain.match(/<dt>/g) || []).length, 4);
equal('about 3 photos', (aboutMain.match(/<img\b/g) || []).length, 3);
const aboutWords = aboutMain.replace(/<[^>]+>/g, ' ').replace(/&[^;]+;/g, ' ').trim().split(/\s+/).length;
check(`about word count (${aboutWords})`, aboutWords >= 225 && aboutWords <= 400);
check('about methodology & imagery', ['formulas, inputs and assumptions', 'Worked examples', 'understand and check their results', 'Every estimate has limitations', 'not as a replacement for professional financial, legal or tax advice'].every((t) => aboutHtml.includes(t)) && fs.existsSync(path.join(root, '../about/IMAGE_SOURCES.md')) && fs.readFileSync(path.join(root, '../about/IMAGE_SOURCES.md'), 'utf8').includes('https://unsplash.com/license'));
for (const name of ['architecture-home.webp', 'architecture-home-720.webp', 'property-planning.webp', 'property-planning-720.webp', 'professional-workspace.webp', 'professional-workspace-720.webp']) {
  check(`about asset ${name}`, fs.existsSync(path.join(root, 'about', name)));
}

// ---------------------------------------------------------------------------
// 4. Shared 16-Tool Mega-Menu & Header / Page Fingerprint Locks (from w8.cjs)
// ---------------------------------------------------------------------------
const frozenHeaders = {
  'index.html': '1dc39f52ed3b90e86b1a4a8c82d30da4195866b67d870e6d0bec165a16236f85',
  'about/index.html': '0b986fc54fe8fc9897fceb243da571e8dbe20dbbb92cd29ee8088e64f5780653',
  'contact/index.html': 'b90b67613a20a5781e747768850aafeb91c1303029dfc7ca00fff39f132342f1',
  'resources/index.html': '4bf2f6b12da161b8566273a3e576dd5f55da3e6edc38ee901134957433690acf',
  'real-estate-crm/index.html': '0db7ea5075d4dee95d25a517b93b3f6acec6fba3b36ee1ca4148a3edfad9269b',
  'tools/index.html': '1cca95d2ff8b205d6832fc41f1bcb7cf88ef14d8828a8b54d9c31103f6f3cf23',
};
const toolMenuPattern = /<div class="tools-menu" id="tools-menu">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const normBrand = (h) => h.replaceAll('real-estate-crm/', 'realtorcrm/').replaceAll('aria-label="Every Real Estate Calculator Tools · Software · Guides, homepage"', 'aria-label="Every Real Estate Calculator, homepage"').replaceAll('Every Real Estate Calculator</span> <em>Tools', 'Every Real Estate Calculator</span><em>Tools');

let menuRef;
const sharedMenuPages = ['index.html', 'about/index.html', 'contact/index.html', 'resources/index.html', 'real-estate-crm/index.html', 'tools/index.html', ...published.map((t) => `${t.publicUrl}index.html`)];
for (const file of sharedMenuPages) {
  const html = read(file);
  const header = html.match(/<header\b[\s\S]*?<\/header>/)[0];
  const menu = header.match(toolMenuPattern)?.[0];
  check(`${file} mega-menu present`, Boolean(menu));
  equal(`${file} 16 menu links`, (menu.match(/data-menu-tool=/g) || []).length, 16);
  check(`${file} menu initially hidden + overlay`, /id="tools-mega-menu" hidden/.test(menu) && html.includes('<div class="tools-menu-overlay" id="tools-menu-overlay" hidden aria-hidden="true"></div>'));
  const prefix = '../'.repeat(file.split('/').length - 1);
  const norm = menu.replaceAll(`href="${prefix}`, 'href="TOOLS/').replaceAll('\r\n', '\n');
  if (menuRef) equal(`${file} normalized mega-menu matches`, norm, menuRef);
  else menuRef = norm;
  for (const [idx, cat] of ['Buying & Financing', 'Property Investment', 'Selling, Tax & Agent Tools'].entries()) {
    const grp = menu.match(new RegExp(`<div class="tools-menu-group" aria-labelledby="tools-group-${idx}">[\\s\\S]*?</ul>`))[0];
    equal(`${file} menu group ${cat}`, Array.from(grp.matchAll(/data-menu-tool="([^"]+)"/g), (m) => m[1]), [
      ['mortgage-calculator', 'down-payment-calculator', 'home-affordability-calculator', 'rent-vs-buy-calculator', 'bridge-loan-calculator'],
      ['cap-rate-calculator', 'rental-yield-calculator', 'commercial-real-estate-calculator', 'irr-calculator', 'wholesale-calculator', 'noi-calculator', 'roi-calculator', 'property-investment-calculator'],
      ['commission-calculator', 'capital-gains-tax-calculator', 'depreciation-calculator'],
    ][idx]);
  }
  const hHash = hash(normBrand(header).replace(toolMenuPattern, 'MENU').replace(/\s+/g, ' ').trim());
  if (frozenHeaders[file]) equal(`${file} header hash`, hHash, frozenHeaders[file]);
  else equal(`${file} header hash`, hHash, '1cca95d2ff8b205d6832fc41f1bcb7cf88ef14d8828a8b54d9c31103f6f3cf23');
  for (const tool of published) {
    check(`${tool.slug} no per-page menu CSS/JS`, !read(`${tool.publicUrl}calculator.css`).includes('tools-mega-menu') && !read(`${tool.publicUrl}calculator.js`).includes('tools-mega-menu'));
    const item = menu.match(new RegExp(`<a class="tools-menu-link" data-menu-tool="${tool.slug}"[\\s\\S]*?</a>`))?.[0] || '';
    check(`${file} ${tool.slug} menu link`, item.includes(`href="${prefix}${tool.publicUrl}"`) && item.includes(`class="tools-menu-name">${esc(tool.title)}</span>`) && !item.includes('tools-menu-description'));
  }
}

// assets/site.js disclosure / hover / Escape / number-wheel tests
class MenuNode {
  constructor() {
    this.attributes = {}; this.events = {}; this.hidden = true; this.members = new Set(); this.classes = new Set();
    this.classList = { toggle: (n) => (this.classes.has(n) ? (this.classes.delete(n), false) : (this.classes.add(n), true)), remove: (n) => this.classes.delete(n) };
  }
  addEventListener(e, fn) { (this.events[e] ||= []).push(fn); }
  setAttribute(k, v) { this.attributes[k] = v; }
  getAttribute(k) { return this.attributes[k]; }
  contains(n) { return n === this || this.members.has(n); }
  focus() { this.focused = true; }
  fire(e, d = {}) { for (const fn of this.events[e] || []) fn({ target: this, detail: 0, ...d }); }
}
const siteScript = read('assets/site.js');
function runMenuScript({ hover = false, media = true } = {}) {
  const ids = Object.fromEntries(['.menu-toggle', '.nav', '#tools-menu', '#tools-menu-toggle', '#tools-mega-menu', '#tools-menu-overlay'].map((k) => [k, new MenuNode()]));
  const doc = new MenuNode(); doc.querySelector = (s) => ids[s]; doc.querySelectorAll = () => [];
  const timers = new Map(); let tid = 0; let onResize;
  const win = media ? { matchMedia: (q) => ({ matches: q.includes('min-width') ? hover : !hover, addEventListener: (_, fn) => { onResize = fn; } }) } : {};
  ids['#tools-menu'].members.add(ids['#tools-menu-toggle']);
  ids['#tools-menu'].members.add(ids['#tools-mega-menu']);
  vm.runInNewContext(siteScript, { window: win, document: doc, setTimeout: (fn) => (timers.set(++tid, fn), tid), clearTimeout: (id) => timers.delete(id) });
  return { ids, doc, timers, resize: () => onResize?.() };
}
let ms = runMenuScript();
ms.ids['#tools-menu-toggle'].fire('click');
equal('mega-menu click opens', ms.ids['#tools-mega-menu'].hidden, false);
ms.doc.activeElement = ms.ids['#tools-menu-toggle'];
ms.doc.fire('keydown', { key: 'Escape' });
check('mega-menu Escape closes & returns focus', ms.ids['#tools-mega-menu'].hidden === true && ms.ids['#tools-menu-toggle'].focused === true);
ms.ids['#tools-menu-toggle'].fire('click'); ms.resize();
equal('mega-menu resize closes', ms.ids['#tools-mega-menu'].hidden, true);
const numEl = { tagName: 'INPUT', type: 'number', value: '450000', blur() { this.blurred = true; } };
ms.doc.activeElement = numEl; ms.doc.fire('wheel', { target: numEl });
check('number-wheel blurs without changing value', numEl.blurred === true && numEl.value === '450000');
ms = runMenuScript({ hover: true });
ms.ids['#tools-menu'].fire('pointerenter');
equal('desktop hover opens menu', ms.ids['#tools-mega-menu'].hidden, false);
ms.ids['#tools-menu'].fire('pointerleave');
for (const fn of ms.timers.values()) fn();
equal('desktop hover leave closes menu', ms.ids['#tools-mega-menu'].hidden, true);

console.log(`PASS site-seo-nav: ${passed} checks verified across ${allHtmlFiles.length} pages.`);
