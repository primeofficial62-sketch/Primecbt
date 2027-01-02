// PRIME CBT Community automatic education and opportunity collector.
// Additive extension of the existing 15-minute RSS collection workflow.
const FEEDS = [
  // Education and student information.
  { url: "https://myschool.ng/news/feeds", name: "Myschool.ng", host: "myschool.ng", tier: "publisher" },
  { url: "https://myschoolgist.com/feed/", name: "MySchoolGist", host: "myschoolgist.com", tier: "publisher" },
  { url: "https://campusportalng.com/feed", name: "Campus Portal", host: "campusportalng.com", tier: "publisher" },
  { url: "https://education.gov.ng/feed/", name: "Federal Ministry of Education", host: "education.gov.ng", tier: "official" },
  { url: "https://jamb.gov.ng/feed/", name: "JAMB", host: "jamb.gov.ng", tier: "official" },
  { url: "https://nuc.edu.ng/feed/", name: "National Universities Commission", host: "nuc.edu.ng", tier: "official" },
  { url: "https://nelf.gov.ng/feed/", name: "NELFUND", host: "nelf.gov.ng", tier: "official" },
  { url: "https://funaab.edu.ng/feed/", name: "FUNAAB", host: "funaab.edu.ng", tier: "official" },
  { url: "https://ptdf.gov.ng/feed/", name: "PTDF", host: "ptdf.gov.ng", tier: "official" },
  { url: "https://nysc.gov.ng/feed/", name: "NYSC", host: "nysc.gov.ng", tier: "official" },
  { url: "https://nanshq.org/feed/", name: "NANS National Headquarters", host: "nanshq.org", tier: "official" },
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
  { url: "https://www.bing.com/news/search?q=Nigerian+universities+OR+FUNAAB+OR+JAMB+OR+NUC+education&format=rss&setmkt=en-NG", name: "Nigerian Higher Education Monitor", host: "www.bing.com", tier: "publisher" },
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
  { url: "https://github.blog/feed/", name: "GitHub Blog", host: "github.blog", tier: "official" },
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
  { url: "https://www.bing.com/news/search?q=AI+challenge+OR+robotics+competition+OR+cybersecurity+CTF+2026&format=rss&setmkt=en-NG", name: "AI and Cybersecurity Challenges Monitor", host: "www.bing.com", tier: "publisher" }
];
const SOURCE_DIRECTORY = [
  ["The Guardian Nigeria","https://guardian.ng/","publisher"],
  ["Vanguard","https://www.vanguardngr.com/","publisher"],
  ["Premium Times","https://www.premiumtimesng.com/","publisher"],
  ["Federal Ministry of Information","https://fmino.gov.ng/","official"],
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
  ["Tech Faculty Nigeria","https://techfaculty.ng/events","publisher"],
  ["Cyber Palava","https://cyberpalava.com/events","publisher"]
];
const MAX_ITEMS_PER_FEED = 30;
const MAX_TOTAL_ITEMS = 600;
const MAX_AGE_DAYS = 30;
const MAX_ARTICLE_IMAGE_LOOKUPS = 5;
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
function validHttpsImage(raw) {
  try { const u = new URL(decodeXml(raw)); return u.protocol === "https:" ? u.href : ""; } catch { return ""; }
}
function extractImage(block) {
  const candidates = [
    block.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*(?:url|href)=["']([^"']+)["']/i)?.[1],
    block.match(/<img\b[^>]*src=["']([^"']+)["']/i)?.[1],
    block.match(/<img\b[^>]*data-src=["']([^"']+)["']/i)?.[1]
  ];
  for (const candidate of candidates) { const image = validHttpsImage(candidate || ""); if (image) return image; }
  return "";
}
export function classify(title, body) {
  const text = (String(title || "") + " " + String(body || "")).toLowerCase();
  const clean = text.replace(/\s+/g, " ");

  // Hard reject political/current-affairs and unrelated crime stories before
  // checking positive keywords: a stray word such as "technology" must not
  // turn a political headline into a Community post.
  const political = /\b(election|electoral|presidential|president|presidency|governor|governorship|senator|senate|house of representatives|political party|opposition party|campaign|candidate|vote|voting|ballot|politician|politics|political crisis|political defection|impeachment|ministerial appointment|cabinet reshuffle|state assembly|national assembly|inec|pvc|apc|pdp|labour party|nnpp|adc|political debate|political rally|party primary|constituency|legislative|lawmakers|political endorsement|election tribunal|polling unit)\b/.test(clean);
  const generalCrime = /\b(kidnap(ping)?|bandit(s|ry)?|armed robbery|murder|fatal accident|police arrest|court remand|terror attack|communal clash)\b/.test(clean);
  if (political || generalCrime) return null;

  // Technology is a valid category, but only technology-specific content qualifies.
  const isTech = /\b(technology|hackathons?|tech fests?|developer events?|coding competitions?|programming contests?|software development|programming|cybersecurity|cyber security|artificial intelligence|machine learning|data science|cloud computing|blockchain|web3|robotics|fintech|devops|open source|app development|web development|mobile development|computer science|information technology|ict|capture the flag|ctf|tech startup|tech industry|digital skills)\b/.test(clean);
  if (isTech) {
    const tags = ["technology", "tech"];
    if (/hackathon|hack challenge|buildathon|coding competition|programming contest|ideathon|ctf|capture the flag/.test(clean)) tags.push("hackathons", "challenges");
    if (/job|career|hiring|recruit|vacancy|internship|intern\b/.test(clean)) tags.push("tech jobs", "internships");
    if (/event|fest|conference|summit|meetup|webinar|workshop|devfest/.test(clean)) tags.push("tech events");
    if (/grant|funding|accelerator|incubat|startup|fellowship/.test(clean)) tags.push("tech opportunities", "startups");
    if (/artificial intelligence|\bai\b|machine learning|llm|generative/.test(clean)) tags.push("AI");
    if (/cybersecurity|cyber security|\bctf\b|capture the flag/.test(clean)) tags.push("cybersecurity");
    return { category: "Tech", tags: [...new Set(tags)] };
  }

  if (/\b(scholarships?|bursaries|fellowships?|stipends?|student loans?|financial aid|tuition funding|fully funded (?:programme|program|scholarship|opportunity)s?)\b/.test(clean)) return { category: "Scholarships & Grants", tags: ["scholarship", "funding", "opportunity"] };
  if (/\b(grants?|seed funding|startup funding|small business funding|business support|entrepreneurship funding|sme financing|innovation fund|founder funding|non[- ]dilutive funding|enterprise support|agribusiness funding)\b/.test(clean)) return { category: "Grant", tags: ["grant", "entrepreneurship", "startup", "business funding"] };
  if (/\b(internship|intern\b|graduate trainee|vacancy|job opening|recruitment|career opportunity|siwes|industrial training|nysc)\b/.test(clean)) return { category: "Jobs & Internships", tags: ["jobs", "internships", "career"] };
  if (/\b(competition|contest|hackathon|challenge|award|prize|innovation call)\b/.test(clean)) return { category: "Competitions", tags: ["competition", "students"] };
  if (/\b(event|conference|summit|workshop|webinar|matriculation|convocation|orientation|seminar)\b/.test(clean)) return { category: "Events & Programmes", tags: ["events", "campus"] };
  if (/\b(research opportunity|research grant|research fellowship|research funding|call for papers|academic journal|research programme)\b/.test(clean)) return { category: "Research Opportunities", tags: ["research", "academia", "opportunity"] };
  if (/\b(study abroad|international student|student exchange|overseas study|international scholarship)\b/.test(clean)) return { category: "Study Abroad", tags: ["study abroad", "students", "opportunity"] };
  if (/\b(admission|post utme|utme|jamb|waec|neco|nelfund|university|polytechnic|college|campus|student|education|school|asuu|nuc|academic calendar|semester|lecture|examination|school fees|tuition|matriculation|convocation|students)\b/.test(clean)) return { category: "Education News", tags: ["education", "students", "Nigeria"] };

  // No catch-all category: unrelated news must never enter the student feed.
  return null;
}
function opportunityMeta(title, body, publishedAt) {
  const text = (title + " " + body).replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  const isOpportunity = /scholarship|bursary|grant|fellowship|stipend|startup funding|small business funding|business support|entrepreneurship funding|sme financing|internship|graduate trainee|vacancy|job opening|recruitment|competition|hackathon|application/.test(lower);
  if (!isOpportunity) return { applicationDeadline: null, opportunityStatus: null };
  const month = "(January|February|March|April|May|June|July|August|September|October|November|December)";
  const patterns = [
    new RegExp("(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date)[^A-Za-z0-9]{0,18}(\\d{1,2}\\s+" + month + "\\s+20\\d{2})", "i"),
    new RegExp("(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date)[^A-Za-z0-9]{0,18}(" + month + "\\s+\\d{1,2},?\\s+20\\d{2})", "i"),
    /(?:deadline|closes?|closing date|applications? close|apply before|apply by|due date)[^A-Za-z0-9]{0,18}(20\d{2}-\d{2}-\d{2})/i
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
  if (deadlineDate && new Date(deadlineDate + "T23:59:59Z").getTime() < now.getTime()) return { applicationDeadline: deadlineDate, opportunityStatus: "expired" };
  if (upcoming) return { applicationDeadline: deadlineDate, opportunityStatus: "upcoming" };
  if (deadlineDate) return { applicationDeadline: deadlineDate, opportunityStatus: "open" };
  // Never claim that an opportunity is open when the source does not provide a deadline.
  return { applicationDeadline: null, opportunityStatus: "deadline_unconfirmed" };
}
function parseFeed(xml, source) {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(x => x[2]);
  return blocks.slice(0, MAX_ITEMS_PER_FEED).map(block => {
    const title = tag(block, "title");
    let link = tag(block, "link");
    if (!link) link = block.match(/<(?:[\w.-]+:)?link\b[^>]*href=["']([^"']+)["']/i)?.[1] || "";
    const sourceUrl = validSourceUrl(link, source.host);
    const descriptionRaw = rawTag(block, "description") || rawTag(block, "summary") || rawTag(block, "encoded") || rawTag(block, "content");
    const description = decodeXml(descriptionRaw).slice(0, 900);
    const published = tag(block, "pubDate") || tag(block, "published") || tag(block, "updated") || tag(block, "date");
    const date = published ? new Date(published) : null;
    return { title, sourceUrl, description, publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : "", imageUrl: extractImage(block), sourceName: source.name, sourceTier: source.tier };
  }).filter(item => item.title && item.sourceUrl);
}
function validSourceUrl(raw, host) {
  try { const url = new URL(raw); return url.protocol === "https:" && (url.hostname === host || url.hostname.endsWith("." + host)) ? url.href : ""; }
  catch { return ""; }
}
async function fetchFeed(source) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(source.url, {
        headers: { "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml", "User-Agent": "PRIME-CBT-CommunityBot/1.2 (+https://prime-cbt.name.ng)" },
        signal: AbortSignal.timeout(12000)
      });
      if (response.ok) return parseFeed(await response.text(), source);
      lastError = new Error(source.name + " feed returned HTTP " + response.status);
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status)) throw lastError;
    } catch (error) {
      lastError = error;
      const transient = error?.name === "TimeoutError" || error?.name === "AbortError" ||
        /fetch failed|network|temporarily/i.test(error?.message || "");
      if (!transient) throw error;
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 700));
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
    const html = (await response.text()).slice(0, 500000);
    const metaImage = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["'][^>]*>/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i);
    const imageMatch = metaImage || html.match(/<(?:img|source)\b[^>]*(?:src|data-src|srcset)=["']([^"']+)["']/i);
    if (imageMatch) {
      const candidate = new URL(decodeXml(imageMatch[1]).split(",")[0].trim().split(" ")[0], item.sourceUrl);
      if (candidate.protocol === "https:") details.imageUrl = candidate.href;
    }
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
  const targets = items.slice(0, MAX_ARTICLE_IMAGE_LOOKUPS);
  let cursor = 0;
  const workers = Array.from({ length: 4 }, async () => {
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
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") throw new Error("D1 database binding is not configured.");
  if (!items.length) return { inserted: 0, updated: 0, skipped: 0 };
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString();
  let inserted = 0, updated = 0, skipped = 0;
  for (const item of items) {
    const sourceUrl = String(item.sourceUrl || "").trim();
    const title = String(item.title || "").trim().slice(0, 240);
    if (!sourceUrl || !title) { skipped++; continue; }
    const existing = await db.prepare("SELECT id,image_url,full_content,application_steps_json,application_url,category,source_verified,application_deadline,opportunity_status FROM connect_campus_posts WHERE source_url=? LIMIT 1").bind(sourceUrl).first();
    if (existing) {
      const oldSteps = (() => { try { return JSON.parse(existing.application_steps_json || "[]"); } catch { return []; } })();
      const nextSteps = Array.isArray(item.applicationSteps) && item.applicationSteps.length && (!Array.isArray(oldSteps) || !oldSteps.length) ? JSON.stringify(item.applicationSteps) : (existing.application_steps_json || "[]");
      const nextContent = item.fullContent && String(item.fullContent).length > String(existing.full_content || "").length ? item.fullContent : existing.full_content;
      const nextStatus = item.opportunityStatus === "expired" ? "expired" :
        item.applicationDeadline ? (item.opportunityStatus || "open") :
        (existing.opportunity_status || item.opportunityStatus || null);
      await db.prepare("UPDATE connect_campus_posts SET image_url=COALESCE(NULLIF(? ,''),image_url),full_content=?,application_steps_json=?,application_url=COALESCE(NULLIF(? ,''),application_url),category=COALESCE(?,category),source_verified=CASE WHEN source_verified=1 OR ?='official' THEN 1 ELSE 0 END,application_deadline=COALESCE(?,application_deadline),opportunity_status=?,updated_at=? WHERE id=?")
        .bind(item.imageUrl || "", nextContent || null, nextSteps, item.applicationUrl || "", item.category || null, item.sourceTier || "", item.applicationDeadline || null, nextStatus, now, existing.id).run();
      updated++;
      continue;
    }
    const duplicate = await db.prepare("SELECT id FROM connect_campus_posts WHERE title=? AND created_at>=? LIMIT 1").bind(title, cutoff).first();
    if (duplicate || item.opportunityStatus === "expired") { skipped++; continue; }
    const tags = [...new Set([...(Array.isArray(item.tags) ? item.tags : []), "automatic", item.sourceTier === "official" ? "official-source" : "publisher-reviewed"])];
    const body = String(item.description || "").trim() || "Read the original announcement from " + String(item.sourceName || "the publisher") + ".";
    const result = await db.prepare("INSERT INTO connect_campus_posts(id,title,body,full_content,application_steps_json,application_url,image_url,category,created_by,audience_scope,school_id,source_tag,content_tags_json,is_published,source_url,application_deadline,opportunity_status,source_verified,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?) ON CONFLICT(source_url) DO NOTHING")
      .bind(crypto.randomUUID(), title, body, item.fullContent || null, JSON.stringify(Array.isArray(item.applicationSteps) ? item.applicationSteps : []), item.applicationUrl || null, item.imageUrl || null, item.category || null, "PRIME CBT • Automatic update", "global", null, item.sourceName || null, JSON.stringify(tags), sourceUrl, item.applicationDeadline || null, item.opportunityStatus || null, item.sourceTier === "official" ? 1 : 0, item.publishedAt || now, now).run();
    const changes = Number(result?.meta?.changes || 0);
    if (changes) inserted++; else skipped++;
  }
  return { inserted, updated, skipped };
}
export async function runCommunityNewsSync(env) {
  const now = Date.now(), cutoff = now - MAX_AGE_DAYS * 86400000;
  // Poll one deterministic half of the source directory every five minutes.
  // Both halves are refreshed within each 10-minute window.
  const sourceBatch = Math.floor(now / 300000) % 2;
  const activeFeeds = FEEDS.filter((_, index) => index % 2 === sourceBatch);
  const collected = [], failures = [];
  let feedCursor = 0;
  const sourceResults = [];
  const feedWorkers = Array.from({ length: 5 }, async () => {
    while (feedCursor < activeFeeds.length) {
      const source = activeFeeds[feedCursor++];
      try { sourceResults.push({ source, entries: await fetchFeed(source) }); }
      catch (error) {
        failures.push({ source: source.name, error: error?.message || String(error) });
        console.error("[community-news] source failed:", source.name, error?.message || String(error));
        sourceResults.push({ source, entries: [] });
      }
    }
  });
  await Promise.all(feedWorkers);
  for (const { entries } of sourceResults) {
    for (const entry of entries) {
      const published = new Date(entry.publishedAt).getTime();
      if (!Number.isFinite(published) || published > now + 5 * 60 * 1000 || published < cutoff) continue;
      const classification = classify(entry.title, entry.description);
      if (!classification) continue;
      const meta = opportunityMeta(entry.title, entry.description, entry.publishedAt);
      // Keep expired records in the sync batch so existing posts can be marked
      // expired. saveItems prevents expired items from being newly published.
      collected.push({ ...entry, ...classification, ...meta });
    }
  }
  const unique = [...new Map(collected.map(item => [item.sourceUrl, item])).values()]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, MAX_TOTAL_ITEMS);
  await enrichThumbnails(unique);
  // Re-check enriched article text: RSS summaries often omit the actual deadline
  // and eligibility details found in the publisher's full announcement.
  for (const item of unique) {
    if (!item.fullContent) continue;
    const refinedCategory = classify(item.title, item.fullContent);
    if (refinedCategory) Object.assign(item, refinedCategory);
    else item.rejectedByContentPolicy = true;
    Object.assign(item, opportunityMeta(item.title, item.fullContent, item.publishedAt));
  }
  // Aggregator feeds can report the same publisher article under several searches.
  const canonical = [...new Map(unique.filter(item => !item.rejectedByContentPolicy).map(item => [item.sourceUrl, item])).values()]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, MAX_TOTAL_ITEMS);
  const saved = canonical.length ? await saveItems(env, canonical) : { inserted: 0, updated: 0, skipped: 0 };
  const result = { sources: activeFeeds.length, sourceBatch: sourceBatch + 1, sourceBatches: 2, refreshIntervalMinutes: 10, registeredSources: FEEDS.length, referenceDirectorySources: SOURCE_DIRECTORY.length, collected: canonical.length, withThumbnails: canonical.filter(item => item.imageUrl).length, ...saved, failedSources: failures.length, failures };
  console.log("[community-news] completed scheduled cycle:", JSON.stringify({ at: new Date().toISOString(), ...result }));
  return result;
}


export async function startCommunityNewsSyncRun(env, startedAt) {
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") return null;
  const id = crypto.randomUUID();
  try {
    await db.prepare("INSERT INTO community_news_sync_runs(id,started_at,status) VALUES(?,?,'running')")
      .bind(id, startedAt || new Date().toISOString()).run();
    return id;
  } catch (error) {
    console.error("[community-news] could not start D1 sync monitor row:", error?.message || String(error));
    return null;
  }
}
export async function finishCommunityNewsSyncRun(env, runId, result, error) {
  if (!runId || !env.DB || typeof env.DB.prepare !== "function") return;
  const failedSources = result?.failures || [];
  const payload = {
    finished_at: new Date().toISOString(),
    status: error ? "failed" : failedSources.length ? "partial" : "success",
    sources_checked: result?.sources || 0,
    registered_sources: result?.registeredSources || 0,
    collected: result?.collected || 0,
    inserted: result?.inserted || 0,
    skipped: result?.skipped || 0,
    failed_sources_json: JSON.stringify(failedSources),
    error_message: error ? String(error?.message || error).slice(0, 1000) : null
  };
  try {
    await env.DB.prepare("UPDATE community_news_sync_runs SET finished_at=?,status=?,sources_checked=?,registered_sources=?,collected=?,inserted=?,skipped=?,failed_sources_json=?,error_message=? WHERE id=?")
      .bind(payload.finished_at,payload.status,payload.sources_checked,payload.registered_sources,payload.collected,payload.inserted,payload.skipped,payload.failed_sources_json,payload.error_message,runId).run();
  } catch (logError) {
    console.error("[community-news] could not finish D1 sync monitor row:", logError?.message || String(logError));
  }
}

const IMAGE_CDN_HOSTS = new Set([
  ...FEEDS.map(feed => feed.host),
  "wp.com", "wordpress.com", "cloudinary.com", "imgix.net",
  "cloudfront.net", "googleusercontent.com", "fbcdn.net",
  "twimg.com", "ytimg.com", "gravatar.com", "akamaized.net",
  "amazonaws.com", "wpengine.com", "wixstatic.com", "unsplash.com"
]);
// Exact publisher hosts observed in published Community records.
const IMAGE_CDN_EXACT_HOSTS = new Set(["global.ariseplay.com", "c76c7bbc41.mjedge.net"]);
function isAllowedImageHost(host) {
  const value = String(host || "").toLowerCase().replace(/\.$/, "");
  return IMAGE_CDN_EXACT_HOSTS.has(value) ||
    [...IMAGE_CDN_HOSTS].some(domain => value === domain || value.endsWith("." + domain));
}
export async function handleCommunityImage(request) {
  const requestUrl = new URL(request.url);
  let target;
  try { target = new URL(requestUrl.searchParams.get("url") || ""); }
  catch { return new Response("Invalid image URL", { status: 400 }); }
  if (target.protocol !== "https:" || !isAllowedImageHost(target.hostname)) return new Response("Image host is not approved", { status: 403 });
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
      if (target.protocol !== "https:" || !isAllowedImageHost(target.hostname)) return new Response("Image redirect host is not approved", { status: 403 });
    }
    const type = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const size = Number(upstream.headers.get("content-length") || 0);
    if (!upstream.ok || !isAllowedImageHost(target.hostname) || !type.startsWith("image/") || size > 8 * 1024 * 1024) return new Response("Image unavailable", { status: 502 });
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
