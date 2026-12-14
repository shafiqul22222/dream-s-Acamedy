// Dreams Academy SEO builder (Node 18+, no dependencies)
//
// What it does:
//  1. Reads your live courses from Firestore (public read, same data your site shows)
//  2. Writes a real, crawlable page for every course:  /course/<slug>/index.html
//  3. Writes real pages for /courses /about /services /blog ... (HTTP 200, own title/description)
//  4. Pre-renders the course list into index.html so Google sees course names without JS
//  5. Regenerates sitemap.xml and robots.txt
//
// Run:  node scripts/build-seo.mjs
// Test without network:  node scripts/build-seo.mjs --input scripts/sample-courses.json

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = (process.env.SITE_URL || 'https://dreamsacademyit.com').replace(/\/+$/, '');
const PROJECT = 'go-pixel-f1c13';
const BRAND = 'Dreams Academy (ড্রিমস একাডেমি)';
const LOGO = 'https://i.postimg.cc/d3Y0KtS5/Dream-s-Academy-Purple-Gold-Logo.png';

const PAGES = [
  { id: 'courses', name: 'Courses', title: `Survey Course ও সব অনলাইন কোর্স | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র সব অনলাইন কোর্স। সার্ভে কোর্স (Survey Course), ফ্রিল্যান্সিং ও ডিজিটাল স্কিল - লাইভ ক্লাস, রেকর্ডেড মডিউল ও সার্টিফিকেটসহ।' },
  { id: 'about', name: 'About', title: `${BRAND} সম্পর্কে - কেন Dreams Academy`, desc: 'ড্রিমস একাডেমি (Dreams Academy) কেন আলাদা: লাইভ প্র্যাকটিক্যাল ক্লাস, গোছানো কোর্স মডিউল, সার্টিফিকেট ও ডেডিকেটেড সাপোর্ট।' },
  { id: 'services', name: 'Services', title: `Digital Services | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র ডিজিটাল সার্ভিসসমূহ ও স্টুডেন্ট সাপোর্ট।' },
  { id: 'video-reviews', name: 'Success Stories', title: `Student Success Stories ও রিভিউ | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র শিক্ষার্থীদের সাফল্যের গল্প ও ভিডিও রিভিউ।' },
  { id: 'noticeboard', name: 'Notice Board', title: `Notice Board | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র সর্বশেষ নোটিশ ও আপডেট।' },
  { id: 'blog', name: 'Blog', title: `Blog - Online Survey ও Skill Guide | ${BRAND}`, desc: 'অনলাইন সার্ভে, ফ্রিল্যান্সিং ও রিমোট স্কিল নিয়ে Dreams Academy (ড্রিমস একাডেমি)-র ব্লগ ও গাইড।' },
  { id: 'contact-us', name: 'Contact', title: `Contact Dreams Academy (যোগাযোগ করুন)`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র সাথে যোগাযোগ করুন - হেল্পলাইন 01703743441, ইমেইল dreams.edus@gmail.com।' },
  { id: 'terms', name: 'Terms & Conditions', title: `Terms & Conditions | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র শর্তাবলি।' },
  { id: 'refund', name: 'Refund Policy', title: `Refund Policy | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র রিফান্ড পলিসি।' },
  { id: 'privacy', name: 'Privacy Policy', title: `Privacy Policy | ${BRAND}`, desc: 'Dreams Academy (ড্রিমস একাডেমি)-র প্রাইভেসি পলিসি।' },
];

// ---------- helpers ----------
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };
const jsonLd = (o) => `<script type="application/ld+json">\n${JSON.stringify(o, null, 2).replace(/</g, '\\u003c')}\n</script>`;
const lines = (x) => Array.isArray(x) ? x.map(String).filter(Boolean) : String(x || '').split('\n').map((t) => t.trim()).filter(Boolean);

// Must stay identical to cpSlugBase / cpBuildList in index.html
const slugBase = (name) => String(name || 'course').toLowerCase().trim().replace(/[^a-z0-9\u0980-\u09FF]+/g, '-').replace(/^-+|-+$/g, '') || 'course';

function fromValue(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
const fromFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)]));

async function loadCourses() {
  const i = process.argv.indexOf('--input');
  if (i > -1) return JSON.parse(await fs.readFile(path.resolve(process.argv[i + 1]), 'utf8'));
  const out = []; let token = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/courses?pageSize=300${token ? '&pageToken=' + encodeURIComponent(token) : ''}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
    const j = await res.json();
    for (const d of j.documents || []) out.push({ id: d.name.split('/').pop(), ...fromFields(d.fields || {}), _updated: d.updateTime || null });
    token = j.nextPageToken || '';
  } while (token);
  return out;
}

function buildList(docs) {
  const used = new Set(), out = [];
  for (const v of docs) {
    if (v.status === false || v.active === false) continue;
    const base = slugBase(v.name); let slug = base;
    if (used.has(slug)) slug = base + '-' + String(v.id).slice(0, 4);
    used.add(slug);
    out.push({ ...v, slug, price: Number(v.currentPrice) || Number(v.price) || 0, img: v.image || v.imageUrl || LOGO, lastmod: String(v._updated || v.updatedAt || '').slice(0, 10) });
  }
  return out;
}

function setHead(html, { title, desc, url, image, extra = '' }) {
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/(<meta name="description" content=")[^"]*(">)/, `$1${esc(desc)}$2`);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(">)/, `$1${url}$2`);
  html = html.replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${url}$2`);
  html = html.replace(/(<meta name="twitter:url" content=")[^"]*(">)/, `$1${url}$2`);
  html = html.replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${esc(title)}$2`);
  html = html.replace(/(<meta name="twitter:title" content=")[^"]*(">)/, `$1${esc(title)}$2`);
  html = html.replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${esc(desc)}$2`);
  html = html.replace(/(<meta name="twitter:description" content=")[^"]*(">)/, `$1${esc(desc)}$2`);
  if (image) {
    html = html.replace(/(<meta property="og:image" content=")[^"]*(">)/, `$1${esc(image)}$2`);
    html = html.replace(/(<meta name="twitter:image" content=")[^"]*(">)/, `$1${esc(image)}$2`);
  }
  return html.replace(/<!--SSR:LD-->[\s\S]*?<!--\/SSR:LD-->/, `<!--SSR:LD-->${extra}<!--/SSR:LD-->`);
}

const crumbs = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })) });

async function write(rel, content) {
  const f = path.join(ROOT, rel);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, content, 'utf8');
}

// ---------- main ----------
const courses = buildList(await loadCourses());
console.log(`Active courses: ${courses.length}`);

// 1) Home: pre-render the course list + ItemList schema
let home = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
const cards = courses.map((c) => `<div class="course-card"><div class="card-thumbnail"><img src="${esc(c.img)}" alt="${esc(c.name)} - Dreams Academy" loading="lazy"></div><div class="card-content"><h3>${esc(c.name)}</h3><p>${esc(clip(c.description || c.shortDescription || '', 140))}</p><a href="/course/${encodeURIComponent(c.slug)}/" class="btn btn-outline course-module-btn" data-slug="${esc(c.slug)}">Course Module</a></div></div>`).join('');
home = home.replace(/<!--SSR:COURSES-->[\s\S]*?<!--\/SSR:COURSES-->/, `<!--SSR:COURSES-->${cards || '<p style="text-align:center;width:100%;">Loading courses...</p>'}<!--/SSR:COURSES-->`);
const itemList = courses.length ? jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Dreams Academy Courses',
  itemListElement: courses.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, url: `${SITE}/course/${encodeURIComponent(c.slug)}/` })) }) : '';
home = home.replace(/<!--SSR:LD-->[\s\S]*?<!--\/SSR:LD-->/, `<!--SSR:LD-->${itemList}<!--/SSR:LD-->`);
await write('index.html', home);

// 2) Section pages (/courses, /about, ...)
for (const p of PAGES) {
  const url = `${SITE}/${p.id}/`;
  await write(`${p.id}/index.html`, setHead(home, { title: p.title, desc: p.desc, url,
    extra: (p.id === 'courses' ? itemList : '') + jsonLd(crumbs([['Home', SITE + '/'], [p.name, url]])) }));
}

// 3) One page per course
for (const c of courses) {
  const url = `${SITE}/course/${encodeURIComponent(c.slug)}/`;
  const desc = clip(c.description || c.shortDescription || `${c.name} কোর্সে ${BRAND}-র অভিজ্ঞ ইন্সট্রাক্টরের সাথে হাতে-কলমে শিখুন। লাইভ ক্লাস, রেকর্ডেড মডিউল ও সার্টিফিকেটসহ।`, 155);
  const title = `${c.name} - অনলাইন কোর্স | ${BRAND}`;
  const course = { '@context': 'https://schema.org', '@type': 'Course', name: c.name, description: desc, url, image: c.img, inLanguage: 'bn',
    provider: { '@type': 'EducationalOrganization', name: 'Dreams Academy', alternateName: 'ড্রিমস একাডেমি', sameAs: SITE + '/' },
    ...(c.price > 0 ? { offers: { '@type': 'Offer', category: 'Paid', price: String(c.price), priceCurrency: 'BDT', availability: 'https://schema.org/InStock', url } } : {}) };
  const hl = lines(c.highlights);
  const body = `<!--SSR:COURSE--><div class="container" style="padding:40px 0;"><nav><a href="/">হোম</a> › <a href="/courses/">কোর্সসমূহ</a> › <span>${esc(c.name)}</span></nav><h1>${esc(c.name)}</h1><p>${esc(c.description || c.shortDescription || desc)}</p>${c.instructor ? `<p>ইন্সট্রাক্টর: ${esc(c.instructor)}</p>` : ''}${c.duration ? `<p>সময়কাল: ${esc(c.duration)}</p>` : ''}${c.price ? `<p>কোর্স ফি: ৳ ${esc(c.price)}</p>` : ''}${hl.length ? `<ul>${hl.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}</div><!--/SSR:COURSE-->`;
  let page = setHead(home, { title, desc, url, image: c.img, extra: jsonLd(course) + jsonLd(crumbs([['Home', SITE + '/'], ['Courses', SITE + '/courses/'], [c.name, url]])) });
  page = page.replace('<div id="course-page-root"></div>', `<div id="course-page-root">${body}</div>`);
  await write(`course/${c.slug}/index.html`, page);
}

// 4) sitemap.xml + robots.txt  (lastmod only where Firestore gives a real update time)
const urls = [[`${SITE}/`, '1.0', ''], ...PAGES.filter((p) => !['terms', 'refund', 'privacy'].includes(p.id)).map((p) => [`${SITE}/${p.id}/`, p.id === 'courses' ? '0.9' : '0.6', '']),
  ...courses.map((c) => [`${SITE}/course/${encodeURIComponent(c.slug)}/`, '0.8', /^\d{4}-\d{2}-\d{2}$/.test(c.lastmod) ? c.lastmod : ''])];
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, p, m]) => `  <url>\n    <loc>${esc(u)}</loc>\n${m ? `    <lastmod>${m}</lastmod>\n` : ''}    <priority>${p}</priority>\n  </url>`).join('\n')}\n</urlset>\n`);
await write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /scripts/\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`Done: ${PAGES.length} section pages, ${courses.length} course pages, ${urls.length} sitemap URLs`);
