import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import europe from "../../../packs/v2/eu-ce.json";
import northAmerica from "../../../packs/v2/na.json";
import site from "../../../website/worker";

const read = (path: string) => readFileSync(`website/${path}`, "utf8");

const LAUNCH = {
	"public/index.html": "Coming to iOS and Android in the first quarter of 2027.",
	"public/pl/index.html": "Na iOS i Androida w pierwszym kwartale 2027 roku.",
	"public/de/index.html": "Kommt im ersten Quartal 2027 für iOS und Android.",
	"public/es/index.html": "Llega a iOS y Android en el primer trimestre de 2027.",
};

describe("landing page", () => {
	it.each(Object.entries(LAUNCH))("%s announces the launch and has no sign-up", (path, text) => {
		const page = read(path);
		expect(page).toContain(`data-i18n="launch">${text}</p>`);
		expect(page).not.toMatch(/<form|<input|waitlist|\bbeta\b/i);
	});

	it("has no sign-up endpoint", () => {
		expect(existsSync("website/worker.js")).toBe(false);
		expect(read("wrangler.jsonc")).not.toMatch(/WAITLIST|worker\.js\b/);
	});
});

const LANGS = ["", "pl/", "de/", "es/"];
/** The model the training guide describes, and the newer one in the app. */
const GUIDE_MODEL = "https://huggingface.co/radomski-dev/critterboard-northern-hemisphere";
const APP_MODEL = `${GUIDE_MODEL}-3k`;
/** Species in `training/vision/results/nh-3k-v1/labels.csv`, without its 14 groups and "No animal". */
const MODEL_SPECIES = /\b3[.,]?463\b/;
const LANDING = [
	"bug-collecting-game/",
	"common-bugs-europe/",
	"insects-by-month/",
	"insect-app-for-kids/",
	"free-insect-identifier/",
	"insect-app-comparison/",
	"garden-insects/",
	"photograph-insects/",
	"bug-hunt/",
	"open-source-insect-identification/",
	"offline-insect-identification/",
	"train-vision-model/",
];
const PAGES = ["", "support/", "privacy/", "terms/", "guides/", ...LANDING];
const pages = PAGES.flatMap((page) => LANGS.map((lang) => page + lang));

describe("search basics on every page", () => {
	it.each(pages)("/%s", (path) => {
		const page = read(`public/${path}index.html`);
		const title = page.match(/<title>([^<]*)/)?.[1] ?? "";
		const description = page.match(/name="description"\s+content="([^"]*)/)?.[1] ?? "";
		expect(title.length).toBeGreaterThan(19);
		expect(title.length).toBeLessThanOrEqual(65);
		expect(description.length).toBeGreaterThan(0);
		// Legal pages reuse their lead as the description; nobody searches for those.
		if (!/^(privacy|terms)/.test(path)) expect(description.length).toBeLessThanOrEqual(160);
		expect(page.match(/<h1/g)).toHaveLength(1);
		if (!path.startsWith("guides")) expect(page.match(/<h2/g)?.length).toBeGreaterThan(3);
		for (const [, src] of page.matchAll(/src="(\/img\/[^"]+)"/g))
			expect(existsSync(`website/public${src}`), src).toBe(true);
		expect(read("public/sitemap.xml")).toContain(`<loc>https://critterboard.app/${path}</loc>`);
		for (const [, json] of page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
			expect(() => JSON.parse(json)).not.toThrow();
		}
	});
});

describe("landing pages", () => {
	it.each(LANGS)("are all linked from the home page guides link and the hub (%s)", (lang) => {
		expect(read(`public/${lang}index.html`)).toContain(`href="/guides/${lang}"`);
		const hub = read(`public/guides/${lang}index.html`);
		for (const slug of LANDING) expect(hub).toContain(`href="/${slug}${lang}"`);
	});

	it.each(LANGS)("common bugs lists 25 species, each with a picture (%s)", (lang) => {
		const page = read(`public/common-bugs-europe/${lang}index.html`);
		expect(page.match(/class="sp"/g)).toHaveLength(25);
		expect(page.match(/<img [^>]*src="\/img\/species\//g)).toHaveLength(25);
	});

	it.each(pages)("credit every species photo with its author and a licence that allows reuse (/%s)", (path) => {
		const cards = read(`public/${path}index.html`).split('src="/img/species/').slice(1);
		for (const card of cards) {
			expect(card).toMatch(/inaturalist\.org\/photos\/\d+"[^>]*>[^<]+<\/a>/);
			expect(card).toMatch(/creativecommons\.org\/(licenses\/by\/4\.0|publicdomain\/zero\/1\.0)\//);
		}
	});

	it.each(pages)("describe every species photo in alt text (/%s)", (path) => {
		expect(read(`public/${path}index.html`)).not.toMatch(/<img src="\/img\/species\/[^>]*alt=""/);
	});

	it.each(LANDING.flatMap((p) => LANGS.map((l) => p + l)))("carry breadcrumbs and article data (/%s)", (path) => {
		const page = read(`public/${path}index.html`);
		const data = [...page.matchAll(/ld\+json">(.*?)<\/script>/gs)].map(
			(m) => JSON.parse(m[1] ?? "") as { "@type": string },
		);
		expect(data.map((d) => d["@type"])).toEqual(expect.arrayContaining(["Article", "BreadcrumbList", "FAQPage"]));
	});

	it.each(pages)("have a preview image that exists (/%s)", (path) => {
		const src = read(`public/${path}index.html`).match(
			/og:image"\s+content="https:\/\/critterboard\.app(\/[^"]+)"/,
		)?.[1];
		expect(src && existsSync(`website/public${src}`), src).toBe(true);
	});

	it("show species photos in the preview of the insect pages", () => {
		for (const slug of ["common-bugs-europe", "insects-by-month", "garden-insects", "photograph-insects", "bug-hunt"])
			expect(read(`public/${slug}/index.html`)).toContain(`https://critterboard.app/img/og/${slug}.jpg`);
	});

	it("have a last-modified date for every sitemap entry", () => {
		const sitemap = read("public/sitemap.xml");
		expect(sitemap.match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)?.length).toBe(sitemap.match(/<loc>/g)?.length);
	});

	it.each(LANGS)("tell how the model on Hugging Face was trained and admit the train/test overlap (%s)", (lang) => {
		const page = read(`public/train-vision-model/${lang}index.html`);
		expect(page).toContain(`href="${GUIDE_MODEL}"`);
		expect(page).toContain(`href="${APP_MODEL}"`);
		expect(page).toContain("hf-hub:radomski-dev/critterboard-northern-hemisphere-3k");
		expect(page).toMatch(/6[.,]?969/);
		expect(page).toMatch(/1[.,]?949/);
		expect(page).toContain("<pre");
		// That is the app's previous model: the page names the current one too.
		expect(page).toMatch(MODEL_SPECIES);
	});

	it.each(LANGS)("link the app's model on Hugging Face (%s)", (lang) => {
		const page = read(`public/open-source-insect-identification/${lang}index.html`);
		expect(page).toContain(`href="${APP_MODEL}"`);
	});

	it("have a unique title and description each", () => {
		const heads = pages.map((p) => read(`public/${p}index.html`).match(/<title>[^<]*<\/title>/)?.[0]);
		expect(new Set(heads).size).toBe(pages.length);
	});
});

describe("species model and region packs", () => {
	it.each([...pages.map((p) => `public/${p}index.html`), "public/llms.txt"])(
		"%s does not describe the Europe-only model or its pack",
		(path) => {
			expect(read(path)).not.toMatch(
				/european-insects|Central Europe|Europ\p{L}* Środkow|Mitteleurop|Europa Central|\b1[., ]?004\b|(About|Około|Rund|Unas) 1[., ]?000|\b248\b|145 MB/iu,
			);
		},
	);

	// Only what the model can name: a pack also lists species kept from older packs. Groups have one-word names.
	const species = (pack: { bugs: { latin: string }[]; labelMap: object }) =>
		pack.bugs.filter((b) => b.latin in pack.labelMap && b.latin.includes(" ")).length;
	const figure = (n: number) => new RegExp(`\\b${Math.floor(n / 1000)}[.,]?${String(n % 1000).padStart(3, "0")}\\b`);
	const packs = [figure(species(europe)), figure(species(northAmerica))];

	it.each(LANGS)("the pages about packs give the species each pack can identify (/%s)", (lang) => {
		for (const page of ["", "offline-insect-identification/", "support/"]) {
			const text = read(`public/${page}${lang}index.html`);
			for (const fact of [...packs, /100 MB/, /88 MB/]) expect(text).toMatch(fact);
		}
		for (const page of ["bug-collecting-game/", "open-source-insect-identification/"])
			for (const fact of packs) expect(read(`public/${page}${lang}index.html`)).toMatch(fact);
	});

	it.each(LANGS)("the pages about the model give the species it knows (/%s)", (lang) => {
		for (const page of ["", "free-insect-identifier/", "insect-app-comparison/", "open-source-insect-identification/"])
			expect(read(`public/${page}${lang}index.html`)).toMatch(MODEL_SPECIES);
		expect(read(`public/${lang}index.html`)).toContain(">88–100 MB<");
	});

	it.each([...pages.map((p) => `public/${p}index.html`), "public/llms.txt"])(
		"%s does not describe the packs before app 1.7",
		(path) => {
			expect(read(path)).not.toMatch(/\b1[.,]?062\b|\b1[.,]?180\b(?!px)|\b(80|91) MB|80–91/);
			// The guide on training, and its card in the hub, are about the model before.
			if (!/train-vision-model|guides/.test(path)) expect(read(path)).not.toMatch(/\b1[.,]?949\b/);
		},
	);

	it.each(LANGS)("help says the location also ranks likely species (/%s)", (lang) => {
		const only =
			/used only to centre the map|służy tylko do wyśrodkowania|dient nur dazu, die Karte|solo sirve para centrar/;
		expect(read(`public/support/${lang}index.html`)).not.toMatch(only);
	});

	it.each([...pages.map((p) => `public/${p}index.html`), "public/llms.txt"])(
		"%s does not count pack entries the model cannot name",
		(path) => {
			expect(read(path)).not.toMatch(figure(europe.bugs.length));
		},
	);
});

describe("rarities", () => {
	it("no pack has a legendary species", () => {
		for (const pack of [europe, northAmerica]) expect(pack.bugs.some((b) => b.rarity === "legendary")).toBe(false);
	});

	it.each([...pages.map((p) => `public/${p}index.html`), "public/llms.txt"])(
		"%s promises no legendary species",
		(path) => {
			expect(read(path)).not.toMatch(/legend[aeä]r/i);
		},
	);
});

describe("photo privacy claims", () => {
	it.each([...pages.map((p) => `public/${p}index.html`), "public/llms.txt"])(
		"%s admits photos can be shared by choice",
		(path) => {
			expect(read(path)).not.toMatch(
				/never uploaded|never train on|don't train on|Nie trenujemy|Nigdy nie trenujemy|trainieren nie|trainieren nicht|No entrenamos|Nunca entrenamos/,
			);
		},
	);
});

describe("site worker", () => {
	const env = { ASSETS: { fetch: async () => new Response("asset") } };
	const get = (url: string) => site.fetch(new Request(url), env);

	it.each([
		["http://critterboard.app/pl/?a=1", "https://critterboard.app/pl/?a=1"],
		["https://www.critterboard.app/support/", "https://critterboard.app/support/"],
		["http://www.critterboard.app/", "https://critterboard.app/"],
	])("redirects %s", async (from, to) => {
		const response = await get(from);
		expect(response.status).toBe(301);
		expect(response.headers.get("location")).toBe(to);
	});

	it("serves the canonical address and local development as they are", async () => {
		expect(await (await get("https://critterboard.app/")).text()).toBe("asset");
		expect(await (await get("http://localhost:8787/")).text()).toBe("asset");
	});

	it("has a 404 page", () => {
		expect(read("public/404.html")).toContain('href="/"');
		expect(read("wrangler.jsonc")).toContain('"not_found_handling": "404-page"');
	});
});

describe("usage statistics claims", () => {
	const files = [...pages.map((p) => `public/${p}index.html`), "public/llms.txt"];
	it.each(files)('%s makes no absolute "no tracking" claim', (path) => {
		expect(read(path)).not.toMatch(/no tracking|bez śledzenia|kein Tracking|sin rastreo|Sentry/i);
	});

	it.each(LANGS)("privacy and support (/%s) say who gets the statistics", (lang) => {
		for (const page of ["privacy/", "support/"])
			expect(read(`public/${page}${lang}index.html`)).toContain("maywind.app");
	});
});
