// PRIME CBT Community automatic education and opportunity collector.
// Phase 5: evidence-backed structured extraction for jobs, grants, events and competitions.
// Additive extension of the existing 15-minute RSS collection workflow.
const FEEDS = [
  // Nigerian newspapers and publishers. Each endpoint is isolated: an unavailable feed
  // is logged and skipped without preventing the remaining publishers from syncing.
  // Education and student information.
  { url: "https://myschool.ng/news/feeds", name: "Myschool.ng", host: "myschool.ng", tier: "publisher" },
  { url: "https://myschoolgist.com/feed/", name: "MySchoolGist", host: "myschoolgist.com", tier: "publisher" },
  { url: "https://campusportalng.com/feed", name: "Campus Portal", host: "campusportalng.com", tier: "publisher" },
  { url: "https://education.gov.ng/feed/", name: "Federal Ministry of Education", host: "education.gov.ng", tier: "official" },
  
  { url: "https://nuc.edu.ng/feed/", name: "National Universities Commission", host: "nuc.edu.ng", tier: "official" },
  { url: "https://nelf.gov.ng/feed/", name: "NELFUND", host: "nelf.gov.ng", tier: "official" },
  
  { url: "https://ptdf.gov.ng/feed/", name: "PTDF", host: "ptdf.gov.ng", tier: "official" },
  { url: "https://nysc.gov.ng/feed/", name: "NYSC", host: "nysc.gov.ng", tier: "official" },
  
  { url: "https://asuu.org.ng/feed/", name: "ASUU", host: "asuu.org.ng", tier: "official" },
  { url: "https://3mtt.nitda.gov.ng/feed/", name: "3MTT", host: "3mtt.nitda.gov.ng", tier: "official" },
  // Scholarships, international opportunities and training publishers.
  { url: "https://opportunitydesk.org/feed/", name: "Opportunity Desk", host: "opportunitydesk.org", tier: "publisher" },
  { url: "https://www.opportunitiesforafricans.com/feed/", name: "Opportunities for Africans", host: "opportunitiesforafricans.com", tier: "publisher" },
  { url: "https://www.afterschoolafrica.com/feed/", name: "After School Africa", host: "afterschoolafrica.com", tier: "publisher" },
  { url: "https://www.scholars4dev.com/feed/", name: "Scholars4Dev", host: "scholars4dev.com", tier: "publisher" },
  { url: "https://scholarshipregion.com/feed/", name: "Scholarship Region", host: "scholarshipregion.com", tier: "publisher" },
  { url: "https://flashlearners.com/feed/", name: "FlashLearners", host: "flashlearners.com", tier: "publisher" },
  { url: "https://studentship.com.ng/feed/", name: "Studentship", host: "studentship.com.ng", tier: "publisher" },
  { url: "https://schoolnews.com.ng/feed/", name: "Nigeria School News", host: "schoolnews.com.ng", tier: "publisher" },
  { url: "https://en.unesco.org/rss.xml", name: "UNESCO", host: "unesco.org", tier: "official" },
  // Google News topic feeds widen discovery beyond publishers with limited RSS archives.
  { url: "https://www.bing.com/news/search?q=scholarships+OR+fellowships+OR+bursaries+Nigeria+OR+Africa&format=rss&setmkt=en-NG", name: "Scholarship News Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=student+grants+OR+funding+OR+fully+funded+programmes+Africa&format=rss&setmkt=en-NG", name: "Student Funding Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=internships+OR+graduate+trainee+OR+student+jobs+Nigeria&format=rss&setmkt=en-NG", name: "Student Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=remote+jobs+OR+entry+level+jobs+Africa&format=rss&setmkt=en-NG", name: "Remote Careers Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=jobs+vacancies+Nigeria+Lagos+Abuja+Port+Harcourt+Kano+Ibadan&format=rss&setmkt=en-NG", name: "Nigeria Nationwide Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=graduate+trainee+OR+entry+level+jobs+Nigeria+2026&format=rss&setmkt=en-NG", name: "Graduate Trainee Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=NYSC+PPA+OR+corps+member+jobs+Nigeria&format=rss&setmkt=en-NG", name: "NYSC and PPA Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=SIWES+OR+industrial+training+OR+student+internship+Nigeria&format=rss&setmkt=en-NG", name: "SIWES and Internship Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=remote+work+OR+work+from+home+jobs+accepting+Nigerians&format=rss&setmkt=en-NG", name: "Nigeria Remote Work Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=government+recruitment+OR+civil+service+vacancy+Nigeria&format=rss&setmkt=en-NG", name: "Government Recruitment Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=NGO+jobs+OR+international+organization+vacancies+Nigeria&format=rss&setmkt=en-NG", name: "NGO and International Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Nigeria+Christmas+bonanza+OR+Christmas+discounts+OR+holiday+sales+2026&format=rss&setmkt=en-NG", name: "Christmas Bonanza Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Nigeria+student+discounts+OR+student+deals+OR+freebies&format=rss&setmkt=en-NG", name: "Student Deals Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Jumia+Nigeria+sale+OR+Konga+discount+OR+Slot+Nigeria+promo&format=rss&setmkt=en-NG", name: "Retail and Gadget Deals Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=bank+fintech+cashback+OR+telecom+data+bonus+Nigeria+offer&format=rss&setmkt=en-NG", name: "Finance and Telecom Offers Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=free+online+courses+OR+free+certification+OR+free+student+training&format=rss&setmkt=en-NG", name: "Free Learning and Certification Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Nigerian+universities+OR+FUNAAB+OR+JAMB+OR+NUC+education&format=rss&setmkt=en-NG", name: "Nigerian Higher Education Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=site%3Ajamb.gov.ng+UTME+admission+registration+Nigeria&format=rss&setmkt=en-NG", name: "JAMB Official Updates Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=site%3Afunaab.edu.ng+FUNAAB+student+campus+admission&format=rss&setmkt=en-NG", name: "FUNAAB Official Updates Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=site%3Ananshq.org+NANS+student+education+Nigeria&format=rss&setmkt=en-NG", name: "NANS Official Updates Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=university+admission+OR+academic+calendar+OR+ASUU+Nigeria&format=rss&setmkt=en-NG", name: "University Updates Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=technology+training+OR+bootcamp+OR+hackathon+Africa+students&format=rss&setmkt=en-NG", name: "Student Skills Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=competitions+OR+awards+OR+innovation+challenge+students+Africa&format=rss&setmkt=en-NG", name: "Student Competitions Monitor", host: "www.bing.com", tier: "publisher" },
  // Dedicated entrepreneurship, startup and SME grant discovery.
  { url: "https://www.bing.com/news/search?q=business+grants+OR+SME+grants+Nigeria&format=rss&setmkt=en-NG", name: "Nigeria Business Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=startup+grants+OR+seed+funding+Africa&format=rss&setmkt=en-NG", name: "African Startup Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=entrepreneurship+grants+OR+founder+funding+Africa&format=rss&setmkt=en-NG", name: "Entrepreneurship Funding Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=youth+enterprise+grants+OR+youth+business+funding+Nigeria&format=rss&setmkt=en-NG", name: "Youth Enterprise Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=women+owned+business+grants+Africa&format=rss&setmkt=en-NG", name: "Women Entrepreneurs Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=small+business+grants+Africa+OR+SME+funding+Africa&format=rss&setmkt=en-NG", name: "African Small Business Funding Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=technology+startup+grants+Africa+OR+innovation+funding+Africa&format=rss&setmkt=en-NG", name: "Technology Startup Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=agriculture+grants+OR+agribusiness+funding+Nigeria+OR+Africa&format=rss&setmkt=en-NG", name: "Agriculture and Agribusiness Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=creative+industry+grants+OR+creative+business+funding+Africa&format=rss&setmkt=en-NG", name: "Creative Business Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=research+innovation+grants+Nigeria+OR+Africa&format=rss&setmkt=en-NG", name: "Research and Innovation Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=non+dilutive+startup+funding+Africa+OR+startup+accelerator+grants&format=rss&setmkt=en-NG", name: "Non-Dilutive Startup Funding Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=business+funding+applications+open+Nigeria+OR+Africa+grant&format=rss&setmkt=en-NG", name: "Open Business Funding Calls Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=NGO+grants+OR+nonprofit+funding+Nigeria+OR+Africa&format=rss&setmkt=en-NG", name: "NGO and Social Enterprise Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=African+entrepreneurship+challenge+grant+OR+business+competition+funding&format=rss&setmkt=en-NG", name: "African Business Challenge Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=export+grants+OR+manufacturing+SME+grants+Nigeria&format=rss&setmkt=en-NG", name: "Export and Manufacturing Grants Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://freetender.net/feed.xml", name: "FreeTender Open Grants Monitor", host: "freetender.net", tier: "publisher" },
  { url: "https://www.grants.gov/rss/GG_OppModByCategory.xml", name: "Grants.gov Federal Opportunities", host: "www.grants.gov", tier: "official" },
  { url: "https://www.ukri.org/opportunity/feed/", name: "UKRI Research Funding Opportunities", host: "www.ukri.org", tier: "official" },
  { url: "https://idrc-crdi.ca/en/funding/rss.xml", name: "IDRC Global South Funding", host: "idrc-crdi.ca", tier: "official" },
  // Dedicated technology ecosystem feeds: hackathons, developer challenges, jobs, events and product/news updates.
  { url: "https://techcabal.com/feed/", name: "TechCabal", host: "techcabal.com", tier: "publisher" },
  { url: "https://techpoint.africa/feed/", name: "Techpoint Africa", host: "techpoint.africa", tier: "publisher" },
  { url: "https://techcrunch.com/feed/", name: "TechCrunch", host: "techcrunch.com", tier: "publisher" },
  { url: "https://github.blog/all.atom", name: "GitHub Blog", host: "github.blog", tier: "official" },
  { url: "https://developers.googleblog.com/feeds/posts/default?alt=rss", name: "Google Developers Blog", host: "developers.googleblog.com", tier: "official" },
  { url: "https://hacks.mozilla.org/feed/", name: "Mozilla Hacks", host: "hacks.mozilla.org", tier: "official" },
  { url: "https://devblogs.microsoft.com/feed/", name: "Microsoft Developer Blogs", host: "devblogs.microsoft.com", tier: "official" },
  { url: "https://aws.amazon.com/about-aws/whats-new/recent/feed/", name: "AWS What's New", host: "aws.amazon.com", tier: "official" },
  { url: "https://www.technologyreview.com/feed/", name: "MIT Technology Review", host: "technologyreview.com", tier: "publisher" },
  { url: "https://hnrss.org/frontpage", name: "Hacker News", host: "hnrss.org", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=hackathons+OR+hackathon+challenges+OR+coding+competitions+worldwide&format=rss&setmkt=en-NG", name: "Global Hackathon Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=hackathons+OR+tech+fests+OR+developer+events+Nigeria+OR+Africa&format=rss&setmkt=en-NG", name: "Africa Tech Events Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=technology+internships+OR+software+developer+jobs+OR+remote+tech+jobs+Africa&format=rss&setmkt=en-NG", name: "Africa Tech Jobs Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=AI+OR+cybersecurity+OR+cloud+computing+OR+software+development+news&format=rss&setmkt=en-NG", name: "Technology News Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=tech+startup+accelerator+OR+developer+grants+OR+technology+funding+Africa&format=rss&setmkt=en-NG", name: "Tech Startup Opportunities Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=AI+challenge+OR+robotics+competition+OR+cybersecurity+CTF+2026&format=rss&setmkt=en-NG", name: "AI and Cybersecurity Challenges Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=site%3Atechpoint.africa+technology+startups+Nigeria+Africa&format=rss&setmkt=en-NG", name: "Techpoint Africa News Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=AI+hackathon+OR+coding+challenge+OR+developer+challenge+OR+DevFest+2026&format=rss&setmkt=en-NG", name: "AI and Developer Challenge Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Zindi+competition+OR+Kaggle+competition+OR+data+science+challenge+2026&format=rss&setmkt=en-NG", name: "Data Science Challenge Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=Devfolio+hackathon+OR+DoraHacks+OR+ETHGlobal+OR+AngelHack&format=rss&setmkt=en-NG", name: "Global Hackathon Platform Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=technology+conference+OR+tech+fest+OR+developer+meetup+Nigeria+Africa+2026&format=rss&setmkt=en-NG", name: "Tech Conference and Festival Monitor", host: "www.bing.com", tier: "publisher" },
  { url: "https://www.bing.com/news/search?q=developer+fellowship+OR+software+engineering+internship+OR+tech+graduate+program+Africa&format=rss&setmkt=en-NG", name: "Developer Fellowship and Internship Monitor", host: "www.bing.com", tier: "publisher" }
];
const SOURCE_DIRECTORY = [
  ["Chevening","https://www.chevening.org/","official"],
  ["Commonwealth Scholarships","https://cscuk.fcdo.gov.uk/","official"],
  ["DAAD","https://www.daad.de/en/","official"],
  ["Mastercard Foundation Scholars Program","https://mastercardfdn.org/","official"],
  ["NNPC and oil-company scholarships","https://www.nnpcgroup.com/","official"],
  ["Tony Elumelu Foundation","https://www.tonyelumelufoundation.org/","official"],
  ["Africa's Business Heroes","https://africabusinessheroes.org/","official"],
  ["Africa Enterprise Challenge Fund","https://www.aecfafrica.org/","official"],
  ["SMEDAN","https://smedan.gov.ng/","official"],
  ["Bank of Industry Nigeria","https://www.boi.ng/","official"],
  ["Development Bank of Nigeria","https://www.devbankng.com/","official"],
  ["Lagos State Employment Trust Fund","https://lsetf.ng/","official"],
  ["United States African Development Foundation","https://www.usadf.gov/","official"],
  ["Global Innovation Fund","https://www.globalinnovation.fund/","official"],
  ["Google for Startups","https://startup.google.com/","official"],
  ["Microsoft for Startups","https://www.microsoft.com/en-us/startups","official"],
  ["AWS Startups","https://aws.amazon.com/startups/","official"],
  ["Women Entrepreneurs Finance Initiative","https://we-fi.org/","official"],
  ["UNDP Funding and Opportunities","https://www.undp.org/","official"],
  ["Mastercard Foundation","https://mastercardfdn.org/","official"],
  ["FundRadar Africa","https://fundradar.africa/en/opportunities?category=grant","publisher"],
  ["Grant Catalyst Africa","https://grantcatalyst.africa/","publisher"],
  ["GrantPilot Nigeria","https://grantpilot.com.ng/","publisher"],
  ["LEAF Africa Funding Opportunities","https://www.leafafrica.org/grants","publisher"],
  ["Africa Startup Portal","https://startups.nuvanta.africa/","publisher"],
  ["Funds for NGOs","https://www2.fundsforngos.org/","publisher"],
  ["Jobberman","https://www.jobberman.com/","job-platform"],
  ["MyJobMag","https://www.myjobmag.com/","job-platform"],
  ["HotNigerianJobs","https://hotnigerianjobs.com/","job-platform"],
  ["NGCareers","https://ngcareers.com/","job-platform"],
  ["Indeed Nigeria","https://ng.indeed.com/","job-platform"],
  ["LinkedIn","https://www.linkedin.com/jobs/","job-platform"],
  ["We Work Remotely","https://weworkremotely.com/","job-platform"],
  ["Remote OK","https://remoteok.com/","job-platform"],
  ["Remotive","https://remotive.com/","job-platform"],
  ["Working Nomads","https://www.workingnomads.com/","job-platform"],
  ["Wellfound","https://wellfound.com/","job-platform"],
  ["Upwork","https://www.upwork.com/","freelance-platform"],
  ["Fiverr","https://www.fiverr.com/","freelance-platform"],
  ["Freelancer","https://www.freelancer.com/","freelance-platform"],
  ["Contra","https://contra.com/","freelance-platform"],
  ["PeoplePerHour","https://www.peopleperhour.com/","freelance-platform"],
  ["Toptal","https://www.toptal.com/","freelance-platform"],
  ["Micro1","https://www.micro1.ai/","job-platform"],
  ["Federal Civil Service Commission","https://fedcivilservice.gov.ng/","official-jobs"],
  ["Nigeria Police Recruitment","https://apply.policerecruitment.gov.ng/","official-jobs"],
  ["Nigerian Army Recruitment","https://recruitment.army.mil.ng/","official-jobs"],
  ["Jumia Nigeria","https://www.jumia.com.ng/","retail-offers"],
  ["Konga","https://www.konga.com/","retail-offers"],
  ["Slot Nigeria","https://slot.ng/","retail-offers"],
  ["MTN Nigeria","https://www.mtn.ng/","student-benefits"],
  ["Airtel Nigeria","https://www.airtel.com.ng/","student-benefits"],
  ["Mecor",null,"needs-identification"],
  ["Devpost Hackathons","https://devpost.com/hackathons","platform"],
  ["Major League Hacking","https://mlh.io/","official"],
  ["HackerEarth Challenges","https://www.hackerearth.com/challenges/","platform"],
  ["HackerRank Contests","https://www.hackerrank.com/contests","platform"],
  ["Unstop Tech Competitions","https://unstop.com/competitions","platform"],
  ["Hack Club","https://hackclub.com/","community"],
  ["Google Developer Groups","https://developers.google.com/community/gdg","official"],
  ["Microsoft Learn Events","https://learn.microsoft.com/events/","official"],
  ["AWS Events","https://aws.amazon.com/events/","official"],
  ["TechCabal","https://techcabal.com/","publisher"],
  ["Techpoint Africa","https://techpoint.africa/","publisher"],
  ["Devfolio Hackathons","https://devfolio.co/hackathons","platform"],
  ["DoraHacks","https://dorahacks.io/","platform"],
  ["Zindi Africa Challenges","https://zindi.africa/competitions","platform"],
  ["Kaggle Competitions","https://www.kaggle.com/competitions","platform"],
  ["AngelHack","https://angelhack.com/","platform"],
  ["ETHGlobal Events","https://ethglobal.com/events","platform"]
];
const MAX_ITEMS_PER_FEED = 20;
const MAX_TOTAL_ITEMS = 250;
// Process the oldest due sources first instead of assigning feeds to wall-clock
// minute buckets. This prevents missed cron ticks from leaving a source stranded.
const MAX_FEEDS_PER_RUN = 7;
const SOURCE_RETRY_DELAY_MS = 10 * 60 * 1000;

// Upstream 503s are outages, not fast-retry conditions. Grants.gov has a
// published multi-day maintenance window, so probe it sparingly while offline.
export function sourceRetryDelayMs(lastError = "", sourceName = "", lastHttpStatus = 0) {
  const message = String(lastError);
  const status = Number(message.match(/HTTP (429|503)\b/i)?.[1] || lastHttpStatus) || 0;
  if (status === 429) return 30 * 60 * 1000;
  if (status === 503) {
    return /grants\.gov/i.test(String(sourceName)) ? 6 * 60 * 60 * 1000 : 60 * 60 * 1000;
  }
  return SOURCE_RETRY_DELAY_MS;
}
export function pendingSourceProbeDelayMs(lastHttpStatus, sourceName = "") {
  const status = Number(lastHttpStatus) || 0;
  if (status === 429) return 30 * 60 * 1000;
  if (status === 503) return /grants\.gov/i.test(String(sourceName)) ? 6 * 60 * 60 * 1000 : 60 * 60 * 1000;
  return 15 * 60 * 1000;
}
const MAX_AGE_DAYS = 30;
const MAX_ARTICLE_IMAGE_LOOKUPS = 8;
const enc = encodeURIComponent;

function decodeXml(value = "") {
  return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function rawTag(xml, name) {
  const re = new RegExp("<(?:[\\w.-]+:)?" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + name + "\\s*>", "i");
  return xml.match(re)?.[1] || "";
}
function tag(xml, name) { return decodeXml(rawTag(xml, name)); }
function bestSrcsetUrl(value) {
  const entries = String(value || "").split(",").map(part => part.trim()).filter(Boolean);
  if (!entries.length) return "";
  return entries.map(part => ({ url: part.split(/\s+/)[0], score: Number((part.match(/([\d.]+)w/) || part.match(/([\d.]+)x/) || [])[1] || 0) }))
    .sort((a, b) => b.score - a.score)[0].url;
}
function imageAttribute(tagText, name) {
  // Match the exact attribute name; a word boundary alone also matches data-src as src.
  return tagText.match(new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(['\\\"])(.*?)\\1", "i"))?.[2] || "";
}
function validHttpsImage(raw, baseUrl = "") {
  try {
    let candidate = decodeXml(String(raw || "")).trim();
    if (!candidate) return "";
    if (candidate.includes(",")) candidate = bestSrcsetUrl(candidate);
    candidate = candidate.split(/\s+/)[0].replace(/^url\(["']?|["']?\)$/g, "");
    if (candidate.startsWith("//")) candidate = "https:" + candidate;
    const u = new URL(candidate, baseUrl || undefined);
    return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".") ? u.href : "";
  } catch { return ""; }
}
function extractImage(block, baseUrl = "") {
  const candidates = [];
  const tags = [...String(block || "").matchAll(/<(?:media:content|media:thumbnail|enclosure|img|source)\b[^>]*>/gi)].map(match => match[0]);
  for (const tagText of tags) {
    if (/^<(?:media:content|media:thumbnail|enclosure)\b/i.test(tagText)) {
      candidates.push(imageAttribute(tagText, "url"), imageAttribute(tagText, "href"));
    } else {
      candidates.push(imageAttribute(tagText, "data-lazy-src"), imageAttribute(tagText, "data-src"),
        imageAttribute(tagText, "data-original"), imageAttribute(tagText, "srcset"), imageAttribute(tagText, "src"));
    }
  }
  for (const candidate of candidates) {
    const image = validHttpsImage(candidate, baseUrl);
    if (image) return image;
  }
  return "";
}
export function classify(title, body, sourceName = "") {
  const rawTitle = String(title || "").trim();
  const titleText = rawTitle.toLowerCase();
  const bodyText = String(body || "").replace(/<[^>]*>/g," ").toLowerCase().slice(0,1800);
  const text = titleText + " " + bodyText;
  const source = String(sourceName || "").toLowerCase();

  // Reject current-affairs, crime, celebrity and general business reporting based
  // on the headline first. Body-only mentions do not veto a genuine opportunity.
  const hardStopTitle = /\b(?:apc|pdp|adc|inec|labour party|senator|senate|governor|governorship|president|presidential|presidency|minister|ministry|lawmakers?|house of representatives|election|electoral|campaign|politician|political party|party candidate|voter(?:s)? register|defection|impeachment|court|judge|police|robbers?|kidnap|killed|murder|dies|death|security claim|insecurity|afcon|fifa|football federation|marriage|celebrity|stock levy|investors|grid collapse|fuel price|exchange rate|assembly passes|house of representatives|court|judge|police|jail|crime|syndicate|robbery|arrested|doubles down|development area)\b/i.test(rawTitle);
  if (hardStopTitle) return null;

  const isStudentAudience = /\b(?:student|students|undergraduates?|postgraduates?|graduates?|young people|youth|early career|university|polytechnic|college|campus|school pupils|researcher|founder|startup|entrepreneur|small business|sme|innovator|developer|women entrepreneurs)\b/.test(text);
  const isApplication = /\b(?:apply|applications? (?:are )?open|now open|call for applications|register|registration (?:is )?open|invites? (?:students|applicants|young)|accepting applications|deadline|how to apply|submit (?:your )?(?:entry|application|proposal)|nominate)\b/.test(text);
  const isOpportunityPublisher = /opportunities for africans|opportunity desk|afterschool africa|scholars4dev|scholarship region|myschool|studentship|ukri research funding|grant monitor|scholarship.*monitor|student competitions monitor|hackathon monitor/.test(source);

  const scholarship = /\b(?:scholarships?|bursaries|fellowships?|student loans?|financial aid|tuition funding)\b/.test(text);
  const grant = /\b(?:grants?|seed funding|startup funding|small business funding|business support|entrepreneurship funding|sme financing|innovation fund|founder funding|non[- ]dilutive funding|enterprise support|agribusiness funding)\b/.test(text);
  if (scholarship && (isApplication || isStudentAudience || isOpportunityPublisher)) {
    return { category: "Scholarships & Grants", tags: ["scholarship","funding","opportunity"] };
  }
  if (grant && isApplication && (isStudentAudience || /grant|funding|startup|business/i.test(rawTitle))) {
    return { category: "Grant", tags: ["grant","entrepreneurship","startup","business funding"] };
  }

  const techActivity = /\b(?:hackathons?|buildathons?|ideathons?|coding challenges?|code challenges?|programming challenges?|developer challenges?|coding competitions?|programming contests?|capture the flag|ctf|tech competitions?|innovation challenges?)\b/.test(text);
  const techTraining = /\b(?:tech|technology|software|coding|programming|cybersecurity|data science|artificial intelligence|machine learning|cloud computing|robotics|digital skills|web development|app development)\b/.test(titleText)
    && /\b(?:bootcamp|training|fellowship|internship|scholarship|challenge|competition|applications? open|apply now|registration open|students?)\b/.test(text);
  if ((techActivity || techTraining) && (isApplication || isStudentAudience || techActivity)) {
    return { category: "Tech", tags: ["technology","tech", ...(techActivity ? ["hackathons","challenges"] : []), ...(isStudentAudience ? ["students"] : [])] };
  }

  const job = /\b(?:internship|intern\b|graduate trainee|vacanc(?:y|ies)|job opening|recruitment|career opportunity|siwes|nysc ppa|entry.level role|full.time role|part.time role|hiring now|job vacancy|we are hiring)\b/.test(text);
  if (job && (isApplication || /\b(?:job|internship|vacancy|hiring|recruitment)\b/.test(titleText))) {
    return { category: "Job Vacancies", tags: ["jobs","careers","Nigeria"] };
  }

  const deal = /\b(?:christmas bonanza|christmas sale|holiday sale|discount|promo code|cashback|student deal|student discount|freebie|free data|data bonus|price slash|flash sale|black friday|new year sale|back.to.school sale)\b/.test(text);
  if (deal && (isStudentAudience || /\b(?:jumia|konga|slot|mtn|airtel|glo|9mobile|student)\b/.test(titleText))) {
    return { category: "Deals & Bonanzas", tags: ["deals","bonanza","student benefits"] };
  }

  const competition = /\b(?:competition|contest|hackathon|challenge|innovation call|youth awards?|student awards?)\b/.test(text);
  if (competition && (isApplication || isStudentAudience) && !/\b(?:wins?|won|emerges? winner|named .* award|honou?rs? .* award|award night)\b/.test(titleText)) {
    return { category: "Competitions", tags: ["competition","students"] };
  }

  const event = /\b(?:event|conference|summit|workshop|webinar|matriculation|convocation|orientation|career fair|expo)\b/.test(text);
  if (event && (isApplication || isStudentAudience) && /\b(?:upcoming|register|registration|invites?|students?|campus|university|career fair|webinar|workshop|orientation)\b/.test(text)) {
    return { category: "Events & Programmes", tags: ["events","campus"] };
  }

  const education = /\b(?:universit(?:y|ies)|polytechnic|college|campus|student|education|school|jamb|waec|neco|nelfund|asuu|nans|funaab|admission|academic|lecture|examination|nuc|school fees|academic calendar|matriculation|convocation)\b/.test(text);
  const educationHeadline = /\b(?:universit(?:y|ies)|polytechnic|college|campus|student|education|school|jamb|waec|neco|nelfund|asuu|nans|funaab|admission|academic calendar|school fees|exam timetable|semester|lecture)\b/.test(titleText);
  if (education && educationHeadline) return { category: "Education News", tags: ["education","students","Nigeria"] };

  return null;
}
export function extractStructuredOpportunity(item) {
  const title = String(item.title || "");
  const body = String(item.fullContent || item.description || "");
  const text = (title + " " + body).replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  const category = String(item.category || "");
  const isJob = /job vacancies|graduate trainee|internship|siwes|nysc|ppa|vacancy|recruitment|hiring|job opening/i.test(category + " " + lower);
  const isGrant = /^(scholarships & grants|grant)$/i.test(category) || /\b(scholarship|bursary|grant|fellowship|stipend|award funding)\b/i.test(lower);
  const isTechOrCompetition = /^(tech|competitions)$/i.test(category) || /\b(hackathon|coding challenge|developer challenge|competition|contest|buildathon|ideathon|ctf)\b/i.test(lower);
  const isEvent = /^(events & programmes)$/i.test(category) || /\b(webinar|conference|summit|workshop|orientation|career fair|expo)\b/i.test(lower);
  const states = ["Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba","Yobe","Zamfara"];
  const state = states.find(name => new RegExp("\\b" + name.replace(/ /g,"\\s+") + "(?:\\s+State)?\\b","i").test(text)) || (/\babuja\b|federal capital territory|\bfct\b/i.test(text) ? "FCT" : "");
  const remote = /\bremote\b|work from home|anywhere in nigeria|distributed team/i.test(text);
  const workMode = remote ? (/\bhybrid\b/i.test(text) ? "Hybrid / Remote" : "Remote") : (/\bhybrid\b/i.test(text) ? "Hybrid" : /on[- ]site|onsite|office[- ]based/i.test(text) ? "On-site" : "");
  const jobType = isJob ? (
    /siwes|industrial training/i.test(text) ? "SIWES / Industrial Training" :
    /nysc|ppa|corps member/i.test(text) ? "NYSC / PPA" :
    /graduate trainee/i.test(text) ? "Graduate Trainee" :
    /internship|intern\b/i.test(text) ? "Internship" :
    /part[- ]time/i.test(text) ? "Part-time" :
    /freelance/i.test(text) ? "Freelance" :
    /contract/i.test(text) ? "Contract" :
    /full[- ]time/i.test(text) ? "Full-time" :
    /entry[- ]level/i.test(text) ? "Entry-level" : "Job Vacancy"
  ) : "";
  const industries = [
    ["Banking & Finance",/\bbank\b|finance|fintech|insurance|accounting/],
    ["Technology",/software|developer|technology|ict|cybersecurity|data science|artificial intelligence/],
    ["Engineering",/engineering|mechanical|electrical|civil engineer/],
    ["Healthcare",/healthcare|hospital|nursing|medical|pharmacy/],
    ["Education",/school|university|teaching|education|lecturer/],
    ["Agriculture",/agriculture|agribusiness|farming/],
    ["Oil & Gas",/oil and gas|petroleum|energy|nnpc/],
    ["Media & Marketing",/media|marketing|communications|content creator|public relations/],
    ["Logistics",/logistics|transport|supply chain|warehouse/],
    ["Hospitality",/hotel|hospitality|restaurant|tourism/],
    ["Construction & Manufacturing",/construction|manufacturing|factory/],
    ["NGO & Development",/ngo|non-governmental|humanitarian|development organization/]
  ];
  const industry = (isJob || isGrant) ? ((industries.find(x => x[1].test(lower)) || [])[0] || "") : "";
  const employer = isJob ? (
    text.match(/(?:employer|company|organisation|organization)\s*[:–-]\s*([^.;\n]{2,90})/i)?.[1] ||
    title.match(/^([A-Z][A-Za-z0-9&.' -]{2,55}?)\s+(?:is|are)\s+(?:hiring|recruiting|seeking|looking for)/)?.[1] ||
    title.match(/^([A-Z][A-Za-z0-9&.' -]{2,55}?)\s+(?:hiring|recruiting|seeks?)\s+/)?.[1] ||
    title.match(/\b(?:jobs?|vacancies|careers?|recruitment)\s+(?:at|with|for)\s+([A-Z][A-Za-z0-9&.' -]{2,55}?)(?=\s+(?:in|across|is|are|seeks?|hiring|recruiting)|[,|]|$)/i)?.[1] ||
    title.match(/\b(?:at|with)\s+([A-Z][A-Za-z0-9&.' -]{2,55}?)(?=\s+(?:in|is|are|seeks?|hiring|recruiting)|[,|]|$)/)?.[1] || ""
  ) : "";
  const salary = isJob ? (text.match(/(?:₦|NGN\s?)(?:\s?[\d,]+(?:\s?[-–to]+\s?(?:₦|NGN)?\s?[\d,]+)?)(?:\s?(?:per month|monthly|per annum|annually|p\.?a\.?))?/i)?.[0] || "") : "";
  const experience = isJob ? (text.match(/(?:\d+\+?\s*(?:-|to)?\s*\d*\s*years?[^.;]{0,70}|(?:no|zero)\s+experience|entry[- ]level)/i)?.[0] || "") : "";
  const qualificationMatch = (isJob || isGrant) ? text.match(/(?:qualifications?|requirements?|who can apply|eligibility)[:：]?\s*([^.!?]{20,420})/i) : null;
  const qualifications = qualificationMatch ? qualificationMatch[1].trim() : ((isJob || isGrant) ? (text.match(/(?:BSc|HND|OND|B\.?Eng|MSc|PhD|SSCE|Bachelor(?:'s)? degree)[^.!?]{0,180}/i)?.[0] || "") : "");
  const eligibility = (isJob || isGrant || isTechOrCompetition) && /eligible|eligibility|open to|must be|applicants? (?:must|should)/i.test(text)
    ? (text.match(/(?:eligible|eligibility|open to|must be|applicants? (?:must|should))[^.!?]{0,240}/i)?.[0] || "") : "";
  const grantProvider = isGrant ? (title.match(/\bby\s+([A-Z][A-Za-z0-9&.' -]{2,55})\s*$/i)?.[1] || text.match(/(?:provided|offered|funded|sponsored|administered|awarded)\s+by\s+([A-Z][A-Za-z0-9&.' -]{2,75}?)(?=[.;,]|$)/i)?.[1] || title.match(/^([A-Z][A-Za-z0-9&.' -]{2,55}?)\s+(?:scholarship|grant|fellowship|bursary)\b/)?.[1] || "") : "";
  const grantAmount = isGrant ? (text.match(/(?:₦|NGN\s?|US\$|USD\s?|\$|£|€)\s?[\d,]+(?:\.\d{1,2})?(?:\s?(?:million|billion|k))?(?:\s?(?:per year|annually|monthly|one[- ]off))?/i)?.[0] || "") : "";
  const grantCoverage = isGrant ? (text.match(/(?:tuition|living expenses|accommodation|travel|stipend|fully funded|partially funded|books|equipment|research costs)[^.!?]{0,180}/i)?.[0] || "") : "";
  const eventLocation = (isEvent || isTechOrCompetition) ? (state ? state + (state === "FCT" ? "" : " State") + ", Nigeria" : (/\bonline|virtual|remote event/i.test(text) ? "Online" : "")) : "";
  const eventMode = (isEvent || isTechOrCompetition) ? (/\bhybrid\b/i.test(text) ? "Hybrid" : /online|virtual|remote event/i.test(text) ? "Online" : /in[- ]person|onsite|on[- ]site|physical venue/i.test(text) ? "In person" : "") : "";
  const organiser = (isEvent || isTechOrCompetition) ? (text.match(/(?:organised|organized|hosted|powered|presented)\s+by\s+([A-Z][A-Za-z0-9&.' -]{2,75}?)(?=[.;,]|$)/i)?.[1] || "") : "";
  const prize = isTechOrCompetition ? (text.match(/(?:prize pool|cash prize|winning prize|awards? worth|up to)\s*[:：]?\s*(?:₦|NGN\s?|US\$|USD\s?|\$|£|€)?[\d,]+(?:\.\d{1,2})?(?:\s?(?:million|billion|k))?/i)?.[0] || "") : "";
  const theme = isTechOrCompetition ? (text.match(/(?:theme|challenge topic|focus area)\s*[:：-]\s*([^.!?]{3,160})/i)?.[1]?.trim() || "") : "";
  const offerBusiness = /deals & bonanzas/i.test(category) ? (["Jumia","Konga","Slot","MTN","Airtel","Glo","9mobile","Shoprite","Amazon","Flutterwave","OPay","PalmPay","Moniepoint","Interswitch","UBA","GTBank","Access Bank","FirstBank"].find(n => new RegExp("\\b"+n.replace(/ /g,"\\s+")+"\\b","i").test(text)) || "") : "";
  const discount = /deals & bonanzas/i.test(category) ? (text.match(/\b\d{1,3}\s?%\s?(?:off|discount|save)\b/i)?.[0] || "") : "";
  const offerTerms = /deals & bonanzas/i.test(category) ? (text.match(/(?:terms and conditions|promo code|valid (?:until|till)|offer applies to)[^.!?]{0,220}/i)?.[0] || "") : "";
  return {
    employerName: employer.trim() || null,
    jobLocation: isJob ? (remote && !state ? "Remote (confirm eligible countries on source)" : state ? state + (state === "FCT" ? "" : " State") + ", Nigeria" : null) : null,
    jobState: isJob ? (state || (remote ? "Remote" : null)) : null,
    jobType: jobType || null, jobWorkMode: isJob ? (workMode || null) : null, jobIndustry: isJob ? (industry || null) : null,
    jobQualifications: isJob ? (qualifications.trim() || null) : null, jobExperience: experience.trim() || null,
    salaryRange: salary.trim() || null, eligibilityText: eligibility.trim() || null,
    grantProvider: grantProvider.trim() || null, grantAmount: grantAmount.trim() || null,
    grantCoverage: grantCoverage.trim() || null, grantIndustry: isGrant ? (industry || null) : null,
    eventOrganiser: organiser.trim() || null, eventLocation: eventLocation || null, eventMode: eventMode || null,
    competitionPrize: prize.trim() || null, competitionTheme: theme || null,
    offerBusinessName: offerBusiness || null, offerDiscount: discount.trim() || null, offerTerms: offerTerms.trim() || null
  };
}
export function opportunityMeta(title, body, publishedAt, category) {
  const text = (title + " " + body + " " + (category || "")).replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  const isOpportunity = /scholarship|bursary|grant|fellowship|stipend|startup funding|small business funding|business support|entrepreneurship funding|sme financing|internship|graduate trainee|vacancy|job opening|recruitment|competition|hack|coding challenge|code challenge|programming challenge|developer challenge|buildathon|ideathon|ctf|application|discount|bonanza|promo|offer|sale|cashback|freebies|job vacancies/.test(lower);
  if (!isOpportunity) return { applicationDeadline: null, opportunityStatus: null, offerValidUntil: null, offerStatus: null };
  const month = "(January|February|March|April|May|June|July|August|September|October|November|December)";
  const patterns = [
    new RegExp("(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date|valid until|promotion ends|sale ends|offer ends|expires on)[^A-Za-z0-9]{0,18}(\\d{1,2}\\s+" + month + "\\s+20\\d{2})", "i"),
    new RegExp("(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date|valid until|promotion ends|sale ends|offer ends|expires on)[^A-Za-z0-9]{0,18}(" + month + "\\s+\\d{1,2},?\\s+20\\d{2})", "i"),
    /(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date|valid until|promotion ends|sale ends|offer ends|expires on)[^A-Za-z0-9]{0,18}(20\d{2}-\d{2}-\d{2})/i
  ];
  let deadline = "";
  for (const pattern of patterns) { const match = text.match(pattern); if (match) { deadline = match[1]; break; } }
  let deadlineDate = null;
  if (deadline) {
    const parsed = new Date(deadline);
    if (Number.isFinite(parsed.getTime())) deadlineDate = parsed.toISOString().slice(0, 10);
  }
  const now = new Date();
  const published = new Date(publishedAt);
  const upcoming = /applications? (?:will|to) open|opens? on|opening date/.test(lower) && !/applications? (?:are )?open/.test(lower);
  if (deadlineDate && new Date(deadlineDate + "T23:59:59Z").getTime() < now.getTime()) return { applicationDeadline: deadlineDate, opportunityStatus: "expired", offerValidUntil: /deals & bonanzas/i.test(text) ? deadlineDate : null, offerStatus: /deals & bonanzas/i.test(text) ? "expired" : null };
  if (upcoming) return { applicationDeadline: deadlineDate, opportunityStatus: "upcoming", offerValidUntil: /deals & bonanzas/i.test(text) ? deadlineDate : null, offerStatus: /deals & bonanzas/i.test(text) ? "active" : null };
  if (deadlineDate) return { applicationDeadline: deadlineDate, opportunityStatus: "open", offerValidUntil: /deals & bonanzas/i.test(text) ? deadlineDate : null, offerStatus: /deals & bonanzas/i.test(text) ? "active" : null };
  // Never claim that an opportunity is open when the source does not provide a deadline.
  return { applicationDeadline: null, opportunityStatus: "deadline_unconfirmed", offerValidUntil: null, offerStatus: /deals & bonanzas/i.test(text) ? "deadline_unconfirmed" : null };
}
function feedEntryLink(block) {
  const atomLinks = [...block.matchAll(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/gi)].map(match => {
    const attrs = match[1] || "";
    const href = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2] || "";
    const rel = attrs.match(/\brel\s*=\s*(["'])(.*?)\1/i)?.[2] || "";
    return { href, rel: rel.toLowerCase() };
  }).filter(item => item.href);
  // Prefer the canonical article URL, but some Atom publishers omit rel="alternate"
  // or expose only a related/enclosure-style href. Use the first HTTPS candidate as
  // a final fallback; resolveFeedEntryUrl still enforces HTTPS and publisher-host rules.
  const preferred = atomLinks.find(item => item.rel === "alternate") || atomLinks.find(item => !item.rel);
  const fallback = preferred || atomLinks[0];
  if (fallback) return decodeXml(fallback.href);
  const textLink = tag(block, "link").trim();
  if (textLink) return textLink;
  // RSS guid is a valid fallback only when it is a URL; validSourceUrl
  // still enforces HTTPS and the registered publisher host.
  const guid = tag(block, "guid").trim();
  return guid;
}
function resolveFeedEntryUrl(raw, source) {
  try {
    const base = source.url && /^https:\/\//i.test(source.url) ? source.url : undefined;
    const resolved = new URL(decodeXml(String(raw || "").trim()), base);
    const githubHosts = new Set(["github.blog", "github.com"]);
    const sourceHost = String(source.host || "").toLowerCase().replace(/^www\./, "");
    const entryHost = resolved.hostname.toLowerCase().replace(/^www\./, "");
    // The official GitHub Blog Atom feed can publish legacy github.com links.
    // Upgrade those trusted first-party links to HTTPS before validation.
    if (resolved.protocol === "http:" && githubHosts.has(sourceHost) && githubHosts.has(entryHost)) {
      resolved.protocol = "https:";
    }
    if (resolved.protocol !== "https:") return "";
    return validSourceUrl(resolved.href, source.host, !!source.allowExternalLinks);
  } catch { return ""; }
}
export function parseFeed(xml, source) {
  const blocks = [...xml.matchAll(/<((?:[\w.-]+:)?)(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1\2\s*>/gi)].map(x => x[3]);
  return blocks.slice(0, MAX_ITEMS_PER_FEED).map(block => {
    const title = tag(block, "title");
    const sourceUrl = resolveFeedEntryUrl(feedEntryLink(block), source);
    const descriptionRaw = rawTag(block, "description") || rawTag(block, "summary") || rawTag(block, "encoded") || rawTag(block, "content");
    const description = decodeXml(descriptionRaw).slice(0, 900);
    const published = tag(block, "pubDate") || tag(block, "published") || tag(block, "updated") || tag(block, "date");
    const date = published ? new Date(published) : null;
    return { title, sourceUrl, description, publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : "", imageUrl: extractImage(block, sourceUrl), sourceName: source.name, sourceId: source.id || null, sourceTier: source.tier, sourceVerified: !!source.sourceVerified };
  }).filter(item => item.title && item.sourceUrl);
}
export function validSourceUrl(raw, host, allowExternal = false) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    const normalizeHost = value => String(value || "").toLowerCase().replace(/^www\./, "");
    const actualHost = normalizeHost(url.hostname);
    const expectedHost = normalizeHost(host);
    const githubBlogFamily = ["github.blog", "github.com"].includes(actualHost) &&
      ["github.blog", "github.com"].includes(expectedHost);
    if (actualHost !== expectedHost && !actualHost.endsWith("." + expectedHost) && !allowExternal && !githubBlogFamily) return "";
    // Collapse tracking variants to one canonical article URL before persistence.
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_[a-z0-9_]+|fbclid|gclid|mc_cid|mc_eid|ref|source)$/i.test(key)) url.searchParams.delete(key);
    }
    url.hash = "";
    return url.href;
  } catch { return ""; }
}
export function alternateNewsFeedUrl(rawUrl) {
  try {
    const original = new URL(rawUrl);
    if (original.protocol !== "https:" || !/(^|\.)news\.google\.com$/i.test(original.hostname)) return "";
    const query = original.searchParams.get("q");
    if (!query) return "";
    return "https://www.bing.com/news/search?q=" + encodeURIComponent(query) + "&format=rss";
  } catch { return ""; }
}
export async function fetchGrantsGovOpportunities(source) {
  const response = await fetch("https://api.grants.gov/v1/api/search2", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "PRIME-CBT-CommunityBot/1.2 (+https://prime-cbt.name.ng)" },
    body: JSON.stringify({ rows: 20, startRecordNum: 0, keyword: "education", oppStatuses: "forecasted|posted" }),
    signal: AbortSignal.timeout(12000)
  });
  source.httpStatus = response.status;
  if (!response.ok) throw new Error("Grants.gov Search2 API returned HTTP " + response.status);
  const payload = await response.json();
  if (Number(payload?.errorcode) !== 0 || !Array.isArray(payload?.data?.oppHits)) {
    throw new Error("Grants.gov Search2 API returned an invalid response.");
  }
  return payload.data.oppHits.map(hit => {
    const openDate = String(hit.openDate || "").trim();
    const closeDate = String(hit.closeDate || "").trim();
    const opened = openDate ? new Date(openDate) : null;
    const publishedAt = opened && Number.isFinite(opened.getTime()) ? opened.toISOString() : "";
    const id = String(hit.id || "").trim();
    const sourceUrl = validSourceUrl("https://www.grants.gov/search-results-detail/" + encodeURIComponent(id), source.host, true);
    const description = [
      "Federal grant opportunity from Grants.gov.",
      hit.agencyName ? "Agency: " + hit.agencyName + "." : "",
      hit.number ? "Funding opportunity number: " + hit.number + "." : "",
      hit.oppStatus ? "Status: " + hit.oppStatus + "." : "",
      openDate ? "Open date: " + openDate + "." : "",
      closeDate ? "Closing date: " + closeDate + "." : "",
      "Check the official Grants.gov page for applicant eligibility and full requirements."
    ].filter(Boolean).join(" ");
    return {
      title: String(hit.title || "").trim(),
      sourceUrl,
      description,
      publishedAt,
      imageUrl: "",
      sourceName: source.name,
      sourceId: source.id || null,
      sourceTier: source.tier || "official",
      sourceVerified: !!source.sourceVerified
    };
  }).filter(item => item.title && item.sourceUrl && item.publishedAt);
}

export async function fetchFeed(source) {
  if (source.name === "Grants.gov Federal Opportunities" || source.url === "https://api.grants.gov/v1/api/search2") {
    return await fetchGrantsGovOpportunities(source);
  }
  const fetchAndParse = async (feedUrl, feedSource) => {
    const response = await fetch(feedUrl, {
      headers: { "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml", "User-Agent": "PRIME-CBT-CommunityBot/1.2 (+https://prime-cbt.name.ng)" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      feedSource.httpStatus = response.status;
      throw new Error(source.name + " feed returned HTTP " + response.status);
    }
    // Record the actual upstream response before parsing. Parser failures are HTTP 200
    // responses, not stale 429/503 outages from an earlier attempt.
    feedSource.httpStatus = response.status;
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    const xml = await response.text();
    const entries = parseFeed(xml, feedSource);
    if (!entries.length && (/text\/html|application\/json/.test(contentType) || /<html[\s>]/i.test(xml.slice(0, 500)))) {
      throw new Error(source.name + " feed returned a web page instead of RSS/Atom (" + (contentType || "unknown content type") + ").");
    }
    if (!entries.length && /<(?:item|entry)\b/i.test(xml)) {
      throw new Error(source.name + " RSS/Atom entries were returned, but no safe HTTPS article links could be parsed.");
    }
    feedSource.httpStatus = response.status;
    return entries;
  };
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const entries = await fetchAndParse(source.url, source);
      source.httpStatus = source.httpStatus || 200;
      return entries;
    } catch (error) {
      lastError = error;
      const fallbackUrl = alternateNewsFeedUrl(source.url);
      // Aggregator feeds may return valid RSS with newly changed redirect wrappers.
      // Retry parser/link-validation failures through Bing News RSS as well as outages.
      const retryable = error?.name === "TimeoutError" || error?.name === "AbortError" ||
        /fetch failed|network|temporarily|HTTP (?:429|503)\b|no safe HTTPS article links could be parsed/i.test(error?.message || "");
      if (fallbackUrl && retryable) {
        // Keep this outside the try block so its response status remains
        // available to the catch handler when Bing itself fails.
        const fallbackSource = { ...source, url: fallbackUrl, host: "www.bing.com", allowExternalLinks: true };
        try {
          // Google News is intermittently rate-limited from edge regions. Use
          // Bing News RSS as a provider fallback, while retaining the original
          // source identity and the HTTPS-only article-link validation.
          const entries = await fetchAndParse(fallbackUrl, fallbackSource);
          source.httpStatus = 200;
          source.providerFallback = "Bing News RSS";
          return entries;
        } catch (fallbackError) {
          // Preserve the provider's actual response status in source-health logs;
          // otherwise a Google parser failure can mask a Bing 429/503 response.
          source.httpStatus = fallbackSource.httpStatus || source.httpStatus;
          lastError = fallbackError;
        }
      }
      const transient = error?.name === "TimeoutError" || error?.name === "AbortError" ||
        /fetch failed|network|temporarily/i.test(error?.message || "");
      if (!transient || attempt === 2) throw lastError;
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  }
  throw lastError || new Error(source.name + " feed could not be reached.");
}
function stripArticleHtml(html) {
  return decodeXml(String(html || "")
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n").trim();
}
export function extractArticleImage(html, baseUrl = "") {
  const source = String(html || "");
  const candidates = [];
  const metaTags = [...source.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0]);
  for (const tagText of metaTags) {
    const key = (imageAttribute(tagText, "property") || imageAttribute(tagText, "name") || "").toLowerCase();
    if (/^(og:image(?::secure_url|:url)?|twitter:image(?::src)?|image)$/.test(key)) {
      const value = imageAttribute(tagText, "content");
      if (value) candidates.push(value);
    }
  }
  const linkTags = [...source.matchAll(/<link\b[^>]*>/gi)].map(match => match[0]);
  for (const tagText of linkTags) {
    if (/\brel\s*=\s*["'][^"']*image_src[^"']*["']/i.test(tagText)) {
      const href = imageAttribute(tagText, "href");
      if (href) candidates.push(href);
    }
  }
  const addStructuredImages = (value, depth = 0) => {
    if (depth > 8 || value == null) return;
    if (typeof value === "string") { candidates.push(value); return; }
    if (Array.isArray(value)) { for (const item of value) addStructuredImages(item, depth + 1); return; }
    if (typeof value !== "object") return;
    for (const key of ["image", "thumbnailUrl", "primaryImageOfPage", "associatedMedia"]) {
      if (Object.prototype.hasOwnProperty.call(value, key)) addStructuredImages(value[key], depth + 1);
    }
    if (value.url && typeof value.url === "string") candidates.push(value.url);
    if (value.contentUrl && typeof value.contentUrl === "string") candidates.push(value.contentUrl);
    if (value["@graph"]) addStructuredImages(value["@graph"], depth + 1);
    if (value.item) addStructuredImages(value.item, depth + 1);
  };
  const jsonLd = [...source.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const match of jsonLd) {
    try { addStructuredImages(JSON.parse(match[1].replace(/^\s*<!--|-->\s*$/g, "").trim())); } catch {}
  }
  const imageTags = [...source.matchAll(/<(?:img|source)\b[^>]*>/gi)].map(match => match[0]);
  for (const tagText of imageTags) {
    for (const attr of ["data-lazy-src", "data-lazy-srcset", "data-src", "data-srcset", "data-original", "data-original-src", "srcset", "src", "data-bg", "data-background", "poster"]) {
      const value = imageAttribute(tagText, attr);
      if (value) candidates.push(value);
    }
  }
  for (const candidate of candidates) {
    const valid = validHttpsImage(candidate, baseUrl);
    if (valid) return valid;
  }
  return "";
}

export function extractCanonicalArticleUrl(html, baseUrl = "") {
  const source = String(html || "");
  const candidates = [];
  for (const tagText of [...source.matchAll(/<link\b[^>]*>/gi)].map(match => match[0])) {
    if (/\brel\s*=\s*["'][^"']*\bcanonical\b[^"']*["']/i.test(tagText)) {
      const href = imageAttribute(tagText, "href");
      if (href) candidates.push(href);
    }
  }
  for (const tagText of [...source.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0])) {
    const key = (imageAttribute(tagText, "property") || imageAttribute(tagText, "name") || "").toLowerCase();
    if (key === "og:url") {
      const value = imageAttribute(tagText, "content");
      if (value) candidates.push(value);
    }
  }
  for (const candidate of candidates) {
    let resolved = "";
    try { resolved = new URL(candidate, baseUrl).href; } catch { continue; }
    const safe = validSourceUrl(resolved, "", true);
    if (!safe) continue;
    const host = new URL(safe).hostname.toLowerCase();
    if (host !== "news.google.com" && !host.endsWith(".news.google.com")) return safe;
  }
  return "";
}
async function articleDetails(item) {
  const details = { fullContent: "", applicationSteps: [], applicationUrl: "", imageUrl: "", sourceUrl: "" };
  try {
    const response = await fetch(item.sourceUrl, { headers: { "Accept": "text/html", "User-Agent": "PRIME-CBT-CommunityBot/1.2 (+https://prime-cbt.name.ng)" }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) return details;
    // Google News RSS links redirect to the publisher's canonical article URL.
    // Store the destination rather than leaving students with an aggregator URL.
    try {
      const finalUrl = new URL(response.url || item.sourceUrl);
      if (finalUrl.protocol === "https:" && finalUrl.hostname !== "news.google.com") details.sourceUrl = finalUrl.href;
    } catch {}
    let html = (await response.text()).slice(0, 500000);
    let articleBase = response.url || item.sourceUrl;
    let finalHost = "";
    try { finalHost = new URL(articleBase).hostname.toLowerCase(); } catch {}
    if (finalHost === "news.google.com" || finalHost.endsWith(".news.google.com")) {
      const canonicalUrl = extractCanonicalArticleUrl(html, articleBase);
      if (canonicalUrl) {
        details.sourceUrl = canonicalUrl;
        try {
          const publisherResponse = await fetch(canonicalUrl, {
            headers: { "Accept": "text/html", "User-Agent": "PRIME-CBT-CommunityBot/1.2 (+https://prime-cbt.name.ng)" },
            signal: AbortSignal.timeout(9000)
          });
          if (publisherResponse.ok) {
            articleBase = publisherResponse.url || canonicalUrl;
            html = (await publisherResponse.text()).slice(0, 500000);
          }
        } catch {}
      }
    }
    details.imageUrl = extractArticleImage(html, articleBase);
    const articleHtml = html.match(/<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)>/i)?.[1] || "";
    const contentHtml = articleHtml || html.match(/<(?:div|section)[^>]*(?:class|id)=["'][^"']*(?:entry-content|post-content|article-content|content-area)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section)>/i)?.[1] || "";
    const full = stripArticleHtml(contentHtml).slice(0, 14000);
    if (full.length > Math.max(500, (item.description || "").length + 120)) details.fullContent = full;
    const textContent = stripArticleHtml(articleHtml || contentHtml || "");
    const linkSource = articleHtml || contentHtml || "";
    const applyAnchor = [...linkSource.matchAll(/<a\b([^>]*?)href=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi)]
      .map(match => ({ href: match[2], label: stripArticleHtml(match[4]) }))
      .find(link => /apply|application portal|submit application|register now|apply now/i.test(link.label));
    if (applyAnchor) {
      try { const u = new URL(decodeXml(applyAnchor.href), item.sourceUrl); if (u.protocol === "https:") details.applicationUrl = u.href; } catch {}
    }
    const howIndex = textContent.search(/how to apply|application process|application procedure|how to submit/i);
    if (howIndex >= 0) {
      const section = textContent.slice(howIndex, howIndex + 4200);
      const afterHeading = section.replace(/^how to apply[^\n]*|^application (?:process|procedure)[^\n]*/i, "").trim();
      const numbered = [...afterHeading.matchAll(/(?:^|\n)\s*(?:\d+[.)]|step\s+\d+[:.)-]?)\s*([^\n]{12,320})/g)].map(x => x[1].trim());
      const bullets = [...afterHeading.matchAll(/(?:^|\n)\s*[•*-]\s*([^\n]{12,320})/g)].map(x => x[1].trim());
      details.applicationSteps = [...new Set([...numbered, ...bullets])].slice(0, 10);
      if (!details.applicationSteps.length) details.applicationSteps = afterHeading.split(/(?<=[.!?])\s+/).filter(s => /apply|visit|submit|complete|upload|register|send|fill|provide/i.test(s) && s.length > 25 && s.length < 320).slice(0, 7);
    }
  } catch (error) { console.warn("[community-news] article enrichment failed:", item.sourceUrl, error?.message || String(error)); }
  return details;
}
async function enrichThumbnails(items) {
  // RSS image metadata is inconsistent. Only spend article-fetch budget on entries
  // that do not already contain a usable image URL.
  const missing = items.filter(item => !validHttpsImage(item.imageUrl, item.sourceUrl) && item.sourceUrl);
  const priority = missing.filter(item => ["Job Vacancies","Deals & Bonanzas","Grant","Scholarships & Grants"].includes(item.category));
  const remainder = missing.filter(item => !priority.includes(item));
  const targets = [...priority.slice(0, MAX_ARTICLE_IMAGE_LOOKUPS), ...remainder.slice(0, Math.max(0, MAX_ARTICLE_IMAGE_LOOKUPS - Math.min(priority.length, MAX_ARTICLE_IMAGE_LOOKUPS)))];
  let cursor = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (cursor < targets.length) {
      const item = targets[cursor++];
      const details = await articleDetails(item);
      if (details.imageUrl) item.imageUrl = details.imageUrl;
      if (details.sourceUrl) item.sourceUrl = details.sourceUrl;
      item.fullContent = details.fullContent;
      item.applicationSteps = details.applicationSteps;
      item.applicationUrl = details.applicationUrl;
    }
  });
  await Promise.all(workers);
}
async function saveItems(env, items) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.");
  const receivedCount = items.length;
  // Do not send incomplete items to the publishing RPC: only entries with a
  // validated publisher thumbnail may enter the public Community feed.
  items = items.filter(item => validHttpsImage(item.imageUrl, item.sourceUrl));
  const missingThumbnailCount = receivedCount - items.length;
  if (!items.length) return { inserted: 0, updated: 0, skipped: missingThumbnailCount };
  // One database round-trip handles source deduplication, enrichment and inserts.
  const response = await fetch(base + "/rest/v1/rpc/prime_community_sync_upsert", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_items: items }),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Could not save Community feed batch (" + response.status + "): " + (await response.text()).slice(0, 500));
  const result = await response.json();
  if (result?.busy) return { inserted: 0, updated: 0, skipped: 0, busy: true };
  return {
    inserted: Number(result?.inserted) || 0,
    updated: Number(result?.updated) || 0,
    skipped: Number(result?.skipped) || 0
  };
}

async function loadConfiguredFeeds(env) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.");
  const response = await fetch(base + "/rest/v1/community_opportunity_sources?select=id,name,website_url,feed_url,source_type,category,is_active,verification_status,check_interval_minutes,last_checked_at,last_http_status,last_error,last_error_at&is_active=eq.true&feed_url=not.is.null&verification_status=eq.verified&order=name.asc", {
    headers: { apikey: key, Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("Could not load the Community source registry (" + response.status + "): " + (await response.text()).slice(0, 300));
  const rows = await response.json();
  return rows.map(row => {
    let url;
    try { url = new URL(row.feed_url); } catch { return null; }
    if (url.protocol !== "https:") return null;
    const verified = row.verification_status === "verified";
    const official = verified && row.source_type === "official";
    const allowExternalLinks = url.hostname === "bing.com" || url.hostname.endsWith(".bing.com") || url.hostname === "news.google.com" || url.hostname.endsWith(".news.google.com") || url.hostname === "hnrss.org" || url.hostname.endsWith(".hnrss.org");
    return { id: row.id, name: row.name, url: url.href, host: url.hostname, allowExternalLinks, tier: official ? "official" : "publisher", sourceVerified: verified, category: row.category, sourceType: row.source_type, checkInterval: Math.max(15, Number(row.check_interval_minutes) || 15), lastCheckedAt: row.last_checked_at, lastHttpStatus: row.last_http_status || null, lastError: row.last_error || null, lastErrorAt: row.last_error_at || null };
  }).filter(Boolean);
}

async function saveSourceHealth(env, results) {
  if (!results.length) return 0;
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(base + "/rest/v1/rpc/prime_community_source_health_batch", {
    method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_results: results }), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Could not update source health: HTTP " + response.status);
  return Number(await response.json()) || 0;
}

async function saveRejectedItems(env, items) {
  if (!items.length) return 0;
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(base + "/rest/v1/community_rejected_items?on_conflict=source_url", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(items.slice(0, 100)), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Could not save rejected Community items: HTTP " + response.status);
  return items.length;
}

async function probePendingSources(env, maxChecks = 3) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return { checked: 0, skipped: 0, results: [], error: "missing_supabase_configuration" };
  const query = new URLSearchParams({
    select: "id,name,feed_url,source_type,last_checked_at,last_http_status",
    is_active: "eq.true",
    verification_status: "eq.pending",
    feed_url: "not.is.null",
    order: "last_checked_at.asc.nullsfirst",
    limit: "100"
  });
  const response = await fetch(base + "/rest/v1/community_opportunity_sources?" + query.toString(), {
    headers: { apikey: key, Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Pending source lookup HTTP " + response.status);
  const rows = await response.json();
  let checked = 0;
  let skipped = 0;
  const results = [];
  for (const row of rows) {
    if (checked >= Math.max(1, Math.min(5, Number(maxChecks) || 3))) break;
    const cooldown = pendingSourceProbeDelayMs(row.last_http_status, row.name);
    if (row.last_checked_at && Date.now() - new Date(row.last_checked_at).getTime() < cooldown) {
      skipped++;
      continue;
    }
    const now = new Date().toISOString();
    let source = null;
    let entries = [];
    let errorMessage = null;
    try {
      const feedUrl = new URL(row.feed_url);
      if (feedUrl.protocol !== "https:") throw new Error("Feed URL must use HTTPS.");
      const host = feedUrl.hostname.toLowerCase();
      const allowExternalLinks = host === "news.google.com" || host.endsWith(".news.google.com") ||
        host === "bing.com" || host.endsWith(".bing.com") ||
        host === "hnrss.org" || host.endsWith(".hnrss.org");
      source = {
        id: row.id, name: row.name, url: feedUrl.href, host,
        allowExternalLinks, tier: row.source_type === "official" ? "official" : "publisher",
        sourceVerified: false
      };
      entries = await fetchFeed(source);
      if (!entries.length) errorMessage = row.name + " feed responded, but no safe article entries were parsed.";
    } catch (error) {
      errorMessage = String(error?.message || error).slice(0, 500);
    }
    const patch = {
      last_checked_at: now,
      last_http_status: source?.httpStatus || null,
      last_items_found: entries.length,
      last_error: errorMessage,
      last_error_at: errorMessage ? now : null
    };
    if (!errorMessage) patch.last_success_at = now;
    const saved = await fetch(base + "/rest/v1/community_opportunity_sources?id=eq." + encodeURIComponent(row.id), {
      method: "PATCH",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(8000)
    });
    if (!saved.ok) throw new Error(row.name + " source health update HTTP " + saved.status);
    checked++;
    results.push({ name: row.name, itemsFound: entries.length, httpStatus: source?.httpStatus || null, error: errorMessage });
  }
  return { checked, skipped, results };
}

export async function runCommunityNewsSync(env) {
  const now = Date.now(), cutoff = now - MAX_AGE_DAYS * 86400000;
  const registry = await loadConfiguredFeeds(env);
  const dueSources = registry.map(source => {
    const lastChecked = source.lastCheckedAt ? new Date(source.lastCheckedAt).getTime() : 0;
    const retrying = !!source.lastError;
    const retryDelay = sourceRetryDelayMs(source.lastError, source.name, source.lastHttpStatus);
    const nextDueAt = !lastChecked ? 0 : lastChecked + (retrying ? retryDelay : source.checkInterval * 60000);
    return { ...source, nextDueAt };
  }).filter(source => source.nextDueAt <= now)
    .sort((a, b) => a.nextDueAt - b.nextDueAt || String(a.name).localeCompare(String(b.name)));
  // A bounded oldest-due queue prevents one slow publisher from blocking
  // other sources; upstream 503s are retried with an outage-aware cooldown.

  const activeFeeds = dueSources.slice(0, MAX_FEEDS_PER_RUN);
  const collected = [], rejected = [], failures = [], health = [];
  let feedCursor = 0;
  const sourceResults = [];
  const feedWorkers = Array.from({ length: 2 }, async () => {
    while (feedCursor < activeFeeds.length) {
      const source = activeFeeds[feedCursor++];
      const checkedAt = new Date().toISOString();
      try {
        const entries = await fetchFeed(source);
        health.push({ sourceId: source.id, checkedAt, httpStatus: source.httpStatus || 200, itemsFound: entries.length, errorMessage: null });
        sourceResults.push({ source, entries });
      } catch (error) {
        const message = error?.message || String(error);
        const status = Number(message.match(/HTTP (\d{3})/)?.[1]) || source.httpStatus || null;
        failures.push({ source: source.name, error: message });
        health.push({ sourceId: source.id, checkedAt, httpStatus: status, itemsFound: 0, errorMessage: message.slice(0, 500) });
        console.error("[community-news] source failed:", source.name, message);
        sourceResults.push({ source, entries: [] });
      }
    }
  });
  await Promise.all(feedWorkers);
  // Persist source health before expensive content/image recovery so a slow
  // publisher or thumbnail backfill cannot make healthy feeds look stalled.
  await saveSourceHealth(env, health);
  for (const { source, entries } of sourceResults) {
    for (const entry of entries) {
      const published = new Date(entry.publishedAt).getTime();
      if (!Number.isFinite(published) || published > now + 5 * 60 * 1000 || published < cutoff) continue;
      const classification = classify(entry.title, entry.description, entry.sourceName);
      if (!classification) {
        rejected.push({ source_id: source.id, source_name: source.name, title: String(entry.title || "").slice(0, 500), description: String(entry.description || "").slice(0, 4000), source_url: entry.sourceUrl, rejection_reason: "Outside PRIME CBT's approved education, student opportunity, jobs, technology, campus and student-benefit scope." });
        continue;
      }
      const meta = opportunityMeta(entry.title, entry.description, entry.publishedAt, classification.category);
      collected.push({ ...entry, ...classification, ...meta, sourceVerified: !!source.sourceVerified });
    }
  }
  const unique = [...new Map(collected.map(item => [item.sourceUrl, item])).values()]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, MAX_TOTAL_ITEMS);
  await enrichThumbnails(unique);
  for (const item of unique) {
    if (item.fullContent) {
      const refinedCategory = classify(item.title, item.fullContent, item.sourceName);
      if (refinedCategory) Object.assign(item, refinedCategory);
      Object.assign(item, opportunityMeta(item.title, item.fullContent, item.publishedAt, item.category));
    }
    Object.assign(item, extractStructuredOpportunity(item));
  }
  const canonical = [...new Map(unique.map(item => [item.sourceUrl, item])).values()]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, MAX_TOTAL_ITEMS);
  const saved = canonical.length ? await saveItems(env, canonical) : { inserted: 0, updated: 0, skipped: 0 };
  const rejectedSaved = await saveRejectedItems(env, rejected);
  const backfilledImages = await backfillMissingAnnouncementImages(env);
  const pendingSourceProbes = await probePendingSources(env, 3);
  const result = { pendingSourceProbes, sources: activeFeeds.length, dueSources: dueSources.length, queueRemaining: Math.max(0, dueSources.length - activeFeeds.length), maxFeedsPerRun: MAX_FEEDS_PER_RUN, registeredSources: registry.length, collected: canonical.length, rejected: rejectedSaved, withThumbnails: canonical.filter(item => item.imageUrl).length, backfilledImages, ...saved, failedSources: failures.length, failures };
  console.log("[community-news] completed scheduled cycle:", JSON.stringify({ at: new Date().toISOString(), ...result }));
  return result;
}

async function backfillMissingAnnouncementImages(env) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return 0;
  const params = new URLSearchParams({
    select: "id,title,source_url",
    is_published: "eq.true",
    source_url: "not.is.null",
    or: "(image_url.is.null,image_url.eq.)",
    category: 'in.("Scholarships & Grants","Grant","Job Vacancies","Tech","Competitions","Events & Programmes","Deals & Bonanzas","Education News")',
    order: "created_at.asc"
  });
  const headers = { apikey: key, Authorization: "Bearer " + key, Prefer: "count=exact" };
  try {
    // Count the full backlog, then rotate a small page across ALL missing-image
    // announcements. This avoids repeatedly scanning only the newest 250 rows
    // and starving older announcements.
    const countResponse = await fetch(base + "/rest/v1/connect_campus_posts?" + params.toString() + "&limit=1", {
      method: "HEAD",
      headers: { ...headers, "Range-Unit": "items", Range: "0-0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!countResponse.ok) throw new Error("image backfill count HTTP " + countResponse.status);
    const contentRange = countResponse.headers.get("content-range") || "";
    const total = Number(contentRange.split("/").pop());
    if (!Number.isFinite(total) || total <= 0) return 0;
    const batchSize = 8;
    const offset = (Math.floor(Date.now() / 60000) * batchSize) % total;
    const fetchPage = async (pageOffset, pageLimit) => {
      if (pageLimit <= 0) return [];
      const pageParams = new URLSearchParams(params);
      pageParams.set("offset", String(pageOffset));
      pageParams.set("limit", String(pageLimit));
      const response = await fetch(base + "/rest/v1/connect_campus_posts?" + pageParams.toString(), {
        headers,
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("image backfill query HTTP " + response.status);
      return await response.json();
    };
    const firstLimit = Math.min(batchSize, total - offset);
    const batch = await fetchPage(offset, firstLimit);
    if (batch.length < batchSize && offset > 0) {
      batch.push(...await fetchPage(0, batchSize - batch.length));
    }
    let cursor = 0, updated = 0;
    const workers = Array.from({ length: 6 }, async () => {
      while (cursor < batch.length) {
        const row = batch[cursor++];
        const sourceUrl = validHttpsImage(row.source_url);
        if (!sourceUrl) continue;
        const details = await articleDetails({ sourceUrl, title: row.title || "" });
        const imageUrl = validHttpsImage(details.imageUrl, sourceUrl);
        if (!imageUrl) continue;
        const patch = await fetch(base + "/rest/v1/connect_campus_posts?id=eq." + encodeURIComponent(row.id) + "&or=(image_url.is.null,image_url.eq.)", {
          method: "PATCH",
          headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ image_url: imageUrl }),
          signal: AbortSignal.timeout(10000)
        });
        if (patch.ok) updated++;
        else console.warn("[community-news] image backfill update failed:", row.id, patch.status);
      }
    });
    await Promise.all(workers);
    return updated;
  } catch (error) {
    console.warn("[community-news] missing-image backfill skipped:", error?.message || String(error));
    return 0;
  }
}

export async function processCommunityOpportunityLifecycle(env) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Community lifecycle processor requires the Supabase service-role key.");
  const response = await fetch(base + "/rest/v1/rpc/prime_community_opportunity_lifecycle", {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("Could not process Community expiry and reminders: HTTP " + response.status + " " + (await response.text()).slice(0, 300));
  return await response.json();
}

export async function startCommunityNewsSyncRun(env, startedAt) {
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return false;
  try {
    // The database RPC atomically leases the collector. Concurrent cron events and
    // authenticated manual sync requests cannot start duplicate crawls.
    const response = await fetch(base + "/rest/v1/rpc/prime_community_start_sync_run", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("sync run lock HTTP " + response.status);
    const runId = await response.json();
    return runId == null ? false : Number(runId);
  } catch (error) {
    console.error("[community-news] could not acquire sync lock:", error?.message || String(error));
    return false;
  }
}
export async function finishCommunityNewsSyncRun(env, runId, result, error) {
  if (!runId) return;
  const base = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return;
  const failedSources = result?.failures || [];
  const payload = {
    finished_at: new Date().toISOString(),
    status: error ? "failed" : failedSources.length ? "partial" : "success",
    sources_checked: result?.sources || 0,
    registered_sources: result?.registeredSources || 0,
    collected: result?.collected || 0,
    inserted: result?.inserted || 0,
    skipped: result?.skipped || 0,
    failed_sources: failedSources,
    error_message: error ? String(error?.message || error).slice(0, 1000) : null
  };
  try {
    const response = await fetch(base + "/rest/v1/community_news_sync_runs?id=eq." + encodeURIComponent(runId), {
      method: "PATCH",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("sync run finish log HTTP " + response.status);
  } catch (logError) {
    console.error("[community-news] could not finish sync monitor row:", logError?.message || String(logError));
  } finally {
    try {
      await fetch(base + "/rest/v1/rpc/prime_community_release_sync_run", {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ p_run_id: Number(runId) }),
        signal: AbortSignal.timeout(8000)
      });
    } catch (releaseError) {
      console.error("[community-news] could not release sync lock:", releaseError?.message || String(releaseError));
    }
  }
}


const IMAGE_CDN_HOSTS = new Set([
  ...FEEDS.map(feed => feed.host),
  "wp.com", "wordpress.com", "cloudinary.com", "imgix.net", "ctfassets.net",
  "cloudfront.net", "googleusercontent.com", "fbcdn.net", "cdninstagram.com", "instagram.com",
  "twimg.com", "ytimg.com", "gravatar.com", "akamaized.net", "amazonaws.com", "wpengine.com",
  "wixstatic.com", "wix.com", "unsplash.com", "pexels.com", "cdn.sanity.io", "substackcdn.com",
  "medium.com", "licdn.com", "linkedin.com", "shopify.com", "cdn.shopify.com",
  "squarespace-cdn.com", "squarespace.com", "azureedge.net", "b-cdn.net", "bunny.net",
  "jsdelivr.net", "gstatic.com", "ggpht.com", "msn.com", "msn.net", "fastly.net", "fastlylb.net", "r2.dev", "r2.cloudflarestorage.com", "cloudflareimages.com"
]);
function isSafePublicImageHost(host) {
  const value = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!value || !value.includes(".") || value === "localhost" || value.endsWith(".localhost") ||
      value.endsWith(".local") || value.endsWith(".internal") || value.endsWith(".test") ||
      value.endsWith(".invalid") || value.endsWith(".example") || value.includes(":") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return false;
  return true;
}
function isAllowedImageHost(host, sourceHost = "") {
  const value = String(host || "").toLowerCase().replace(/\.$/, "");
  const source = String(sourceHost || "").toLowerCase().replace(/\.$/, "");
  if (!isSafePublicImageHost(value)) return false;
  if (source && (value === source || value.endsWith("." + source))) return true;
  return [...IMAGE_CDN_HOSTS].some(domain => value === domain || value.endsWith("." + domain));
}
export async function handleCommunityImage(request) {
  const requestUrl = new URL(request.url);
  let target, sourceHost = "";
  try { target = new URL(requestUrl.searchParams.get("url") || ""); }
  catch { return new Response("Invalid image URL", { status: 400 }); }
  try {
    const source = new URL(requestUrl.searchParams.get("source") || "");
    if (source.protocol === "https:" && isSafePublicImageHost(source.hostname)) sourceHost = source.hostname;
  } catch {}
  if (target.protocol !== "https:" || target.username || target.password || (target.port && target.port !== "443") ||
      !isAllowedImageHost(target.hostname, sourceHost)) return new Response("Image host is not approved", { status: 403 });
  try {
    let upstream;
    for (let hop = 0; hop < 4; hop++) {
      upstream = await fetch(target.href, {
        headers: {
          "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.9",
          "User-Agent": "Mozilla/5.0 (compatible; PRIME-CBT-Community/1.0)",
          "Referer": target.origin + "/"
        },
        redirect: "manual",
        signal: AbortSignal.timeout(10000)
      });
      if (![301, 302, 303, 307, 308].includes(upstream.status)) break;
      const location = upstream.headers.get("location");
      if (!location || hop === 3) return new Response("Image redirect unavailable", { status: 502 });
      target = new URL(location, target.href);
      if (target.protocol !== "https:" || target.username || target.password || (target.port && target.port !== "443") ||
          !isAllowedImageHost(target.hostname, sourceHost)) return new Response("Image redirect host is not approved", { status: 403 });
    }
    const type = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const size = Number(upstream.headers.get("content-length") || 0);
    if (!upstream.ok || !isAllowedImageHost(target.hostname, sourceHost) || !type.startsWith("image/") || size > 8 * 1024 * 1024) return new Response("Image unavailable", { status: 502 });
    const body = await upstream.arrayBuffer();
    if (!body.byteLength || body.byteLength > 8 * 1024 * 1024) return new Response("Image unavailable", { status: 502 });
    return new Response(body, { status: 200, headers: {
      "Content-Type": type,
      "Content-Length": String(body.byteLength),
      "Cache-Control": "public, max-age=86400, s-maxage=604800",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*"
    }});
  } catch (error) {
    console.error("[community-image] image fetch failed:", error?.message || String(error));
    return new Response("Image fetch failed", { status: 502 });
  }
}
