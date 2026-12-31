import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const sharedAuth = await readFile(new URL('../prime-auth.js', import.meta.url), 'utf8');
const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
const authPages = await Promise.all(['signup.html', 'login.html', 'auth.html', 'pdf-reader.html'].map(name => readFile(new URL(`../${name}`, import.meta.url), 'utf8')));
const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materialsHtml = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const mediaOptimizer = await readFile(new URL('../media-optimizer.js', import.meta.url), 'utf8');
const connect = await readFile(new URL('../connect.js', import.meta.url), 'utf8');
const communityRedesign = await readFile(new URL('../community-redesign.js', import.meta.url), 'utf8');
const communityPage = await readFile(new URL('../community.html', import.meta.url), 'utf8');
const extractedPages = ['index', 'pdf-reader', 'materials', 'practice', 'profile', 'community', 'home', 'signup', 'login', 'auth'];
const extractedHtml = await Promise.all(extractedPages.map(name => readFile(new URL(`../${name}.html`, import.meta.url), 'utf8')));
const extractedCss = await Promise.all([
  'phase4-index-inline-1.css', 'phase4-index-inline-2.css',
  'phase4-pdf-reader-inline-1.css', 'phase4-materials-inline-1.css',
  'phase4-practice-inline-1.css', 'phase4-profile-inline-1.css',
  'phase4-profile-inline-2.css', 'phase4-community-inline-1.css',
  'phase4-home-inline-2.css', 'phase4-home-inline-3.css',
  'phase4-signup-inline-1.css', 'phase4-signup-inline-2.css',
  'phase4-login-inline-1.css', 'phase4-login-inline-2.css',
  'phase4-auth-inline-1.css', 'phase4-auth-inline-2.css'
].map(name => readFile(new URL(`../assets/${name}`, import.meta.url), 'utf8')));
const fontPages = await Promise.all(['materials.html', 'profile.html', 'community.html', 'practice.html', 'pdf-reader.html']
  .map(name => readFile(new URL(`../${name}`, import.meta.url), 'utf8')));

test('static assets use bounded stale-while-revalidate caching', () => {
  assert.match(sw, /staleWhileRevalidate\(request, STATIC_CACHE, MAX_STATIC_ASSETS\)/);
  assert.match(sw, /const MAX_STATIC_ASSETS = 240/);
  assert.match(sw, /assetRequests\.has\(key\)/);
  assert.match(sw, /response\.clone\(\)/);
});

test('private, authenticated and non-cacheable responses are never stored', () => {
  assert.match(sw, /request\.headers\.has\("authorization"\)/);
  assert.match(sw, /request\.headers\.has\("cookie"\)/);
  assert.match(sw, /no-store|private/);
  assert.match(sw, /delete\(request\)/);
  assert.match(sw, /set-cookie/);
  assert.match(sw, /vary\.split\(","\)/);
});

test('HTML navigation and API responses always bypass persistent page caching', () => {
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)\) return/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.match(sw, /cache: "no-store"/);
  assert.doesNotMatch(sw, /cache\.put\(request, response\.clone\(\)\)[\s\S]{0,80}request\.mode === "navigate"/);
});

test('the service worker runtime version rotates with the cache policy', () => {
  assert.match(sw, /v132-cbt-navigation-resilience-20261228/);
  assert.match(sw, /prime-static-v133-cbt-navigation-resilience/);
  assert.match(sw, /prime-images-\$\{VERSION\}/);
  assert.match(sw, /prime-offline-\$\{VERSION\}/);
});

test('home keeps authentication and premium startup scripts ordered and synchronous', () => {
  assert.match(home, /prime-auth\.js[\s\S]*?profile-gate\.js/);
  assert.match(home, /supabase-js@2\.45\.4/);
  assert.match(home, /maintenance-gate\.js" defer/);
  assert.match(home, /profile-reminder\.js" defer/);
});

test('welcome and dashboard pages retain a system-font fallback', () => {
  assert.match(extractedCss.join(' '), /Inter,system-ui,sans-serif/);
  assert.match(extractedCss.join(' '), /system-ui\s*,\s*sans-serif/);
});

test('navigation prefetch remains intent-driven and avoids eager page sweeps', () => {
  assert.match(nav, /prefetchDestination/);
  assert.doesNotMatch(nav, /PRIME_PREWARM|warmMainSections|scheduleWarm/);
});


test('large page styles are externalized in cascade-preserving cacheable groups', () => {
  for (const html of extractedHtml) {
    const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    assert.doesNotMatch(markup, /<style\b/i);
    assert.match(markup, /assets\/phase4-[a-z-]+-inline-\d+\.css\?v=\d{8}(?:-[a-z0-9-]+)?/);
  }
  assert.equal(extractedCss.length, 16);
  assert.ok(extractedCss.every(css => css.trim().length > 50));
});

test('web fonts never block first render and retain no-script fallbacks', () => {
  for (const html of fontPages) {
    const activeMarkup = html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');
    assert.match(activeMarkup, /rel="preload" as="style" href="https:\/\/fonts\.googleapis\.com/);
    assert.match(html, /<noscript>[\s\S]*fonts\.googleapis\.com[\s\S]*?<\/noscript>/i);
    assert.doesNotMatch(activeMarkup, /rel="stylesheet" href="https:\/\/fonts\.googleapis\.com/);
  }
});

test('Materials catalog requests are deduplicated per user and briefly cached in memory', () => {
  assert.match(learn, /const materialsCatalogRequests=new Map\(\)/);
  assert.match(learn, /materialsCatalogRequests\.has\(ownerId\)/);
  assert.match(learn, /materialsCatalogRequests\.set\(ownerId,pending\)/);
  assert.match(learn, /expiresAt:Date\.now\(\)\+45000/);
  assert.match(learn, /String\(user\?\.id\|\|''\)===ownerId/);
  assert.match(learn, /getCourseMaterialsCatalog\(ownerId\)/);
});

test('Materials rendering libraries are retained because the lesson renderer uses them', () => {
  assert.match(learn, /window\.marked\?\.parse/);
  assert.match(learn, /window\.DOMPurify\.sanitize/);
  assert.match(learn, /window\.renderMathInElement/);
});

test('community image previews are lazy and decoded asynchronously', () => {
  const community = extractedHtml[5];
  assert.match(community, /connectGroupCoverPreview[^>]*loading="lazy"[^>]*decoding="async"/);
  assert.match(community, /connectAttachmentPreviewImage[^>]*loading="lazy"[^>]*decoding="async"/);
});

test('lesson-only third-party libraries load on demand rather than at Materials startup', () => {
  assert.doesNotMatch(materialsHtml, /cdn\.jsdelivr\.net\/npm\/(?:marked|dompurify|katex)/i);
  assert.match(learn, /ensureLessonRenderer\(\)/);
  assert.match(learn, /loadLessonScript\('https:\/\/cdn\.jsdelivr\.net\/npm\/marked\/marked\.min\.js'/);
  assert.match(learn, /loadLessonScript\('https:\/\/cdn\.jsdelivr\.net\/npm\/dompurify@3\.2\.6\/dist\/purify\.min\.js'/);
  assert.match(learn, /loadLessonScript\('https:\/\/cdn\.jsdelivr\.net\/npm\/katex@0\.16\.22\/dist\/contrib\/auto-render\.min\.js'/);
  assert.match(learn, /const rendererReady=ensureLessonRenderer\(\)/);
});

test('authentication and PDF reader critical scripts retain their original execution mode', () => {
  assert.match(home, /prime-auth\.js[\s\S]*?profile-gate\.js/);
  assert.match(authPages[0], /Nigerian institutions/);
  for (const page of authPages.slice(0, 3)) {
    assert.match(page, /prime-auth\.js\?v=20261231-auth-session-fix/);
    assert.match(page, /window\.PrimeAuth && window\.PrimeAuth\.client/);
    assert.doesNotMatch(page, /createClient\(SUPABASE_URL/);
  }
  assert.match(sharedAuth, /https:\/\/ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.match(sharedAuth, /flowType: 'pkce'/);
  assert.match(sharedAuth, /PRODUCTION_ORIGIN = 'https:\/\/prime-cbt\.name\.ng'/);
  assert.match(sharedAuth, /function signInWithGoogle\(path\)/);
  assert.match(sharedAuth, /!initialSettled && event === 'INITIAL_SESSION'/);
  for (const page of authPages.slice(0, 3)) {
    assert.match(page, /PrimeAuth\.signInWithGoogle\(/);
    assert.match(page, /waitForInitialSession\(\)\.then/);
    assert.doesNotMatch(page, /auth\.onAuthStateChange\(\(event, session\)/);
    assert.doesNotMatch(page, /localhost/);
  }
  assert.match(sharedAuth, /persistSession: true/);
  assert.match(authPages[3], /<script type="module">[\s\S]*loadMaterial\(\)/);
  assert.doesNotMatch(home + authPages.join(' '), /phase4-(?:home-dashboard|signup|login|auth|pdf-reader)-runtime\.js/);
  assert.ok(home.length < 100000);
  assert.ok(authPages[0].length < 120000 && authPages[1].length < 120000 && authPages[2].length < 120000);
  assert.ok(authPages[3].length < 165000);
});

test('community images are resized and compressed before upload when browser support permits', () => {
  assert.match(mediaOptimizer, /createImageBitmap\(file\)/);
  assert.match(mediaOptimizer, /maxDimension/);
  assert.match(mediaOptimizer, /canvas\.toBlob\(resolve, 'image\/webp', quality\)/);
  assert.match(mediaOptimizer, /blob\.size >= file\.size/);
  assert.match(connect, /PrimeMediaOptimizer\.optimizeImage\(file\)/);
  assert.match(communityRedesign, /PrimeMediaOptimizer\.optimizeImage\(file\)/);
  assert.match(communityPage, /media-optimizer\.js/);
  assert.match(communityRedesign, /m\.loading='lazy';m\.decoding='async'/);
  assert.match(connect, /img\.loading='lazy';img\.decoding='async'/);
});
