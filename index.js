import express from 'express';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { connect } from 'puppeteer-real-browser';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import os from 'os';

const app = express();
const PORT = process.env.PORT || 3000;
const require = createRequire(import.meta.url);
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const DRIVE_HOST = 'drive10.csplayer2.space';
const OLD_DRIVE_HOST = 'drive.csplayer2.space';

const DECOY_IDS = new Set([
    'wjqqnzxkhobmgaaq', 'oppprqmwzuiclrnu', 'cuxvuffrhdiksqca', 'aregbpucetxaoqhk',
    'juqzejspunqnmsha', 'azjocibutufjjkiu', 'mhljzubcqcfhbfep', 'yvawoydvmrcdkpmr',
    'rsafwjadkmqvdewx', 'hebsdlxfnatbrhbb', 'bjgeygxuerjfhxnv', 'vnaebvwrgbldmzww',
    'sgjhayxnwxljnriq', 'sgaobrkuytqhlxpy', 'khcghcpgeoyvfxfy', 'euzvahcpetbshmbt',
    'ksxyfjfqkqdlnfnq', 'xkvtxffzhqcsoafd', 'lxqtoacbmmoqyoqa', 'lmgjritjymwftqqp',
    'lmhmrvzgrdxbzojn', 'fwyyhyybhgffvehe', 'yyizywocaiibioxp', 'qzajhedgkloczhzc',
    'emibxjymvvxfxznc', 'yzekklntmwsgipkx', 'pfmdxfctjngzgeth', 'kwpmuycpajhohwle',
    'vqnbljczkbfspdpi', 'tgllmkpbygdlteuj', 'nhggtxegxlkfkfrp', 'uojfxfrafhypuyvv',
    'aiqniwhcyipxoqdo', 'brwwhmhobithqxtd', 'mklapnddcdosusmo', 'shobuujfpipylejs',
    'eepvfytpstfyemxt', 'uzgfvphiczknmqck', 'svveorpeowmxtaig', 'racalrlegiixtfwa',
    'yuyffogrrpwunino', 'ghrtqhyjcpmatzui', 'jugkntpnvbbsxdqi', 'ncubhlkcygnqginx',
    'aihvbtqifkbkyiyg', 'jfsocilatucddvof', 'llucniuufgsjdqmp', 'vrkvwbxndmjluxch',
    'yuyausdduvtbemuf', 'hdjpwteaajncopqr', 'tdtypzqathhmchks', 'etmxnfmslbirgdmh',
    'mgeabpqrlxncoajz', 'oecbtgshugcgxweu', 'immwcpjcrvqjadvi', 'wiwgicgqzbesykdi',
    'pullcjnjyfuadvew', 'ywbnjgjphnvnbuif', 'hvjvmjrhgnxgbnyu', 'jvnwwrvehoawurqg',
    'emlsiejtsyjyqqde', 'eyjgkwzglcevkqsm'
]);

const CHROME_PATHS = [
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe')
];

const CHROME_PATH = process.env.CHROME_PATH || CHROME_PATHS.find(p => fs.existsSync(p));

function detectChromeMajorVersion(exePath) {
    if (!exePath || process.platform !== 'win32') return '131';
    try {
        const { execSync } = require('child_process');
        const escaped = exePath.replace(/'/g, "''");
        const ver = execSync(
            `powershell -NoProfile -Command "(Get-Item '${escaped}').VersionInfo.ProductVersion"`,
            { stdio: ['ignore', 'pipe', 'ignore'] }
        ).toString().trim();
        const major = ver.split('.')[0];
        return /^\d+$/.test(major) ? major : '131';
    } catch {
        return '131';
    }
}

const CHROME_MAJOR = detectChromeMajorVersion(CHROME_PATH);
const WIN_W = randInt(1280, 1440);
const WIN_H = randInt(768, 900);

const COMMON_HEADERS = {
    'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Connection': 'keep-alive',
    'Sec-CH-UA': `"Google Chrome";v="${CHROME_MAJOR}", "Chromium";v="${CHROME_MAJOR}", "Not=A?Brand";v="24"`,
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1'
};

const CHROME_FLAGS = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--lang=en-US,en',
    '--mute-audio',
    `--window-size=${WIN_W},${WIN_H}`
];

const BASE_PROFILE_DIR = path.join(os.tmpdir(), 'cs-real-profile');

const log = (tag, msg) => {
    const time = new Date().toISOString().split('T')[1].split('.')[0];
    console.log(`[${time}] [${tag}] ${msg}`);
};

app.use(express.json());

function safeUrl(url) {
    try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol);
    } catch {
        return false;
    }
}

function extractRealThumbnail($el) {
    if (!$el || !$el.length) return null;
    const candidates = [
        $el.attr('data-src'),
        $el.attr('data-original'),
        $el.attr('data-lazy-src'),
        $el.attr('src')
    ];
    for (const url of candidates) {
        if (url && url.startsWith('http') && !url.startsWith('data:image')) {
            return url.trim();
        }
    }
    return null;
}

function normalizeDriveUrl(inputUrl) {
    if (!inputUrl || typeof inputUrl !== 'string') return inputUrl;
    try {
        const parsed = new URL(inputUrl);
        if (
            parsed.hostname === OLD_DRIVE_HOST ||
            parsed.hostname.endsWith(`.${OLD_DRIVE_HOST}`) ||
            parsed.hostname === 'drive.csplayer2.space'
        ) {
            parsed.hostname = DRIVE_HOST;
        }
        return parsed.toString();
    } catch {
        return inputUrl.replace(/drive\.csplayer2\.space/gi, DRIVE_HOST);
    }
}

function prepareProfileDir() {
    if (process.env.KEEP_PROFILE === '1') {
        fs.mkdirSync(BASE_PROFILE_DIR, { recursive: true });
        return { dir: BASE_PROFILE_DIR, cleanup: false };
    }
    const runDir = path.join(os.tmpdir(), `cs-prof-${process.pid}-${randInt(1000, 9999)}`);
    fs.mkdirSync(runDir, { recursive: true });
    return { dir: runDir, cleanup: true };
}

function cleanupDirSafe(dirPath) {
    try {
        fs.rmSync(dirPath, { recursive: true, force: true });
    } catch {}
}

// =========================================================================
// 0. REQUEST LOGGER MIDDLEWARE
// =========================================================================
app.use((req, res, next) => {
    const startTime = Date.now();
    const reqId = Math.random().toString(36).substring(2, 7).toUpperCase();
    req.reqId = reqId;

    log(`REQ:${reqId}`, `➡️  Incoming ${req.method} ${req.originalUrl} | IP: ${req.ip}`);

    res.on('finish', () => {
        const duration = Date.now() - startTime;
        log(`RES:${reqId}`, `⬅️  Completed ${res.statusCode} in ${duration}ms`);
        console.log('-------------------------------------------------------------------------');
    });

    next();
});

// =========================================================================
// 1. SCRAPING & RESOLVING FUNCTIONS (MOVIES + TV SHOWS)
// =========================================================================

async function searchContent(query, reqId) {
    const searchUrl = `https://cinesubz.lk/?s=${encodeURIComponent(query)}`;
    log(`SEARCH:${reqId}`, `🔍 Fetching URL: ${searchUrl}`);

    const { data } = await axios.get(searchUrl, {
        headers: {
            ...COMMON_HEADERS,
            'Referer': 'https://cinesubz.lk/',
            'Sec-Fetch-Site': 'none'
        },
        timeout: 30000
    });

    const $ = cheerio.load(data);
    const results = [];
    const seenUrls = new Set();

    $('.page-body .display-item .item-box, .display-item .item-box').each((i, el) => {
        const anchor = $(el).find('> a').first();
        const title = anchor.attr('title')?.trim() || $(el).find('.item-desc-title h3').text().trim();
        const url = anchor.attr('href');

        if (title && url && !seenUrls.has(url)) {
            seenUrls.add(url);
            const type = url.includes('/tvshows/')
                ? 'TV Series'
                : (url.includes('/episodes/') ? 'Episode' : 'Movie');
            results.push({ title, type, url });
        }
    });

    log(`SEARCH:${reqId}`, `✅ Found ${results.length} results for "${query}"`);
    return results;
}

async function resolveZtLink(ztLinkUrl, reqId, refererUrl = 'https://cinesubz.lk/') {
    if (!safeUrl(ztLinkUrl)) return null;
    log(`ZT-RESOLVE:${reqId}`, `⏳ Fetching ZT redirect page: ${ztLinkUrl}`);

    try {
        const { data } = await axios.get(ztLinkUrl, {
            headers: {
                ...COMMON_HEADERS,
                'Referer': refererUrl
            },
            timeout: 20000,
            maxRedirects: 10
        });
        const $ = cheerio.load(data);
        const rawLink = $('#link').attr('href');

        if (!rawLink) {
            log(`ZT-RESOLVE:${reqId}`, `❌ #link element not found on page`);
            return null;
        }

        const urlMappings = [
            { search: ['https://google.com/server11/1:/', 'https://google.com/server12/1:/', 'https://google.com/server13/1:/'], replace: `https://${DRIVE_HOST}/server1/` },
            { search: ['https://google.com/server21/1:/', 'https://google.com/server22/1:/', 'https://google.com/server23/1:/'], replace: `https://${DRIVE_HOST}/server2/` },
            { search: ['https://google.com/server3/1:/'], replace: `https://${DRIVE_HOST}/server3/` },
            { search: ['https://google.com/server4/1:/'], replace: `https://${DRIVE_HOST}/server4/` },
            { search: ['https://google.com/server5/1:/'], replace: `https://${DRIVE_HOST}/server5/` },
            { search: ['https://google.com/server6/'], replace: `https://${DRIVE_HOST}/server6/` },
            { search: ['https://google.com/server7/'], replace: `https://${DRIVE_HOST}/server7/` }
        ];

        let driveUrl = rawLink;
        for (const mapping of urlMappings) {
            for (const search of mapping.search) {
                if (driveUrl.includes(search)) {
                    driveUrl = driveUrl.replace(search, mapping.replace);
                    break;
                }
            }
        }

        driveUrl = normalizeDriveUrl(driveUrl);

        if (driveUrl.includes('.mp4') && !driveUrl.includes('?ext=')) driveUrl = driveUrl.replace('.mp4', '?ext=mp4');
        else if (driveUrl.includes('.mkv') && !driveUrl.includes('?ext=')) driveUrl = driveUrl.replace('.mkv', '?ext=mkv');
        else if (driveUrl.includes('.zip') && !driveUrl.includes('?ext=')) driveUrl = driveUrl.replace('.zip', '?ext=zip');

        log(`ZT-RESOLVE:${reqId}`, `✅ Mapped Drive URL: ${driveUrl}`);
        return driveUrl;
    } catch (err) {
        log(`ZT-RESOLVE:${reqId}`, `⚠️ Failed to resolve ${ztLinkUrl}: ${err.message}`);
        return null;
    }
}

async function getPageInfoAndQualities(targetUrl, reqId, baseUrl = '', includeEpisodes = false) {
    if (!safeUrl(targetUrl)) {
        throw new Error('Invalid content URL.');
    }

    log(`INFO:${reqId}`, `🎞️  Fetching full details: ${targetUrl}`);

    const { data } = await axios.get(targetUrl, {
        headers: {
            ...COMMON_HEADERS,
            'Referer': 'https://cinesubz.lk/'
        },
        timeout: 30000
    });
    const $ = cheerio.load(data);

    const schemaType = $('.content-info').attr('itemtype') || '';
    const isTvShow = targetUrl.includes('/tvshows/') || schemaType.includes('TVSeries') || $('#episodes-section').length > 0;
    const isEpisode = targetUrl.includes('/episodes/');

    const title = $('.details-title h3').first().text().trim()
        || $('meta[property="og:title"]').attr('content')?.trim()
        || 'Unknown Title';

    const tagline = $('.movie-tagline-box .tagline-text').first().text().trim() || null;

    let poster = extractRealThumbnail($('.content-poster img.poster-img').first())
        || extractRealThumbnail($('.content-poster img').first())
        || extractRealThumbnail($('.poster img').first());

    if (!poster) {
        const ogImage = $('meta[property="og:image"]').last().attr('content');
        if (ogImage && ogImage.startsWith('http') && !ogImage.includes('loho.png')) {
            poster = ogImage.trim();
        }
    }

    if (!poster) {
        $('script[type="application/ld+json"]').each((i, el) => {
            if (poster) return;
            try {
                const jsonText = $(el).html() || '';
                const match = jsonText.match(/"thumbnailUrl"\s*:\s*"([^"]+)"/);
                if (match && match[1]) {
                    poster = match[1].replace(/\\\//g, '/');
                }
            } catch {}
        });
    }

    const descClone = $('.details-desc').first().clone();
    descClone.find('br').replaceWith('\n');
    const synopsis = descClone.text()
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .join('\n\n') || null;

    const imdbId = $('.imdb-data').attr('data-imdb') || null;
    const imdbText = $('.data-imdb').text().replace(/\s+/g, ' ').trim();
    const imdbMatch = imdbText.match(/IMDb:\s*([\d.]+)/i);
    const imdbRating = imdbMatch ? imdbMatch[1] : null;

    const siteRating = $('.zt_rating_vgs').first().text().trim() || null;
    const qualityBadge = $('.details-data .data-quality').first().text().trim() || null;
    const duration = $('.details-data span[itemprop="duration"]').first().text().trim() || null;
    const releaseDate = $('meta[itemprop="dateCreated"]').attr('content')?.trim() || null;

    const genres = [];
    $('.details-genre a').each((i, el) => {
        const g = $(el).text().trim();
        if (g && !g.startsWith('#') && !genres.includes(g)) {
            genres.push(g);
        }
    });

    let director = null;
    let year = null;
    let subtitleBy = null;
    let country = null;

    $('.details-info p').each((i, el) => {
        const label = $(el).find('strong').text().trim().toLowerCase();
        const value = $(el).clone().children('strong').remove().end().text().trim();
        if (label.includes('director')) director = value || null;
        else if (label.includes('year')) year = value || null;
        else if (label.includes('subtitle')) subtitleBy = value || null;
        else if (label.includes('country')) country = value || null;
    });

    const cast = [];
    $('.zt-cast-card').each((i, el) => {
        const name = $(el).find('.zt-cast-name').text().trim();
        const character = $(el).find('.zt-cast-role').text().trim() || null;
        if (name) {
            cast.push({ name, character });
        }
    });

    const movieMeta = {
        title,
        tagline,
        url: targetUrl,
        poster,
        synopsis,
        details: {
            imdbId,
            imdbRating,
            siteRating,
            quality: qualityBadge,
            releaseDate,
            year,
            duration,
            director,
            subtitleBy,
            country,
            genres
        },
        cast
    };

    if (isTvShow) {
        const seasons = [];
        $('.season-select ul.episodes-list').each((i, ulEl) => {
            const seasonNum = parseInt($(ulEl).attr('data-season'), 10) || (i + 1);
            const episodes = [];

            $(ulEl).find('li a.episode-link').each((j, aEl) => {
                const epUrl = $(aEl).attr('href');
                const epNum = parseInt($(aEl).find('.ep-num').text().trim(), 10) || (j + 1);
                const epTitle = $(aEl).find('.ep-title').text().trim() || `Episode ${epNum}`;
                if (epUrl) {
                    episodes.push({
                        season: seasonNum,
                        episode: epNum,
                        title: epTitle,
                        url: epUrl
                    });
                }
            });

            if (episodes.length > 0) {
                const seasonData = {
                    season: seasonNum,
                    episodeCount: episodes.length,
                    seasonDownloadUrl: baseUrl
                        ? `${baseUrl}/download?url=${encodeURIComponent(targetUrl)}&season=${seasonNum}`
                        : null
                };

                if (includeEpisodes) {
                    seasonData.episodes = episodes;
                }

                seasons.push(seasonData);
            }
        });

        log(`INFO:${reqId}`, `✅ TV Show parsed: ${seasons.length} seasons found`);
        return {
            type: 'tvshow',
            movie: movieMeta,
            seasons
        };
    }

    const rawQualities = [];
    $('.movie-download-link-item a, .download-link-item a').each((i, el) => {
        const ztUrl = $(el).attr('href');
        const metaText = $(el).find('.movie-download-meta, .download-meta').text().trim();

        if (ztUrl && metaText) {
            const parts = metaText.split('•').map(p => p.trim());
            rawQualities.push({
                label: metaText,
                quality: parts[0] || metaText,
                size: parts[1] || null,
                language: parts[2] || null,
                ztUrl
            });
        }
    });

    log(`INFO:${reqId}`, `⚡ Resolving ${rawQualities.length} ZT links in parallel...`);

    const downloads = await Promise.all(
        rawQualities.map(async (item) => {
            const driveUrl = await resolveZtLink(item.ztUrl, reqId, targetUrl);
            return {
                label: item.label,
                quality: item.quality,
                size: item.size,
                language: item.language,
                ztUrl: item.ztUrl,
                driveUrl
            };
        })
    );

    log(`INFO:${reqId}`, `✅ Completed full info + ${downloads.length} resolved links`);

    return {
        type: isEpisode ? 'episode' : 'movie',
        movie: movieMeta,
        downloads
    };
}

// =========================================================================
// 2. REAL BROWSER HELPERS (LINUX LAUNCH + CDP HARDENING + MOUSE CLICK)
// =========================================================================

async function launchRealChrome(reqId, tag = 'BROWSER') {
    const isLinux = process.platform === 'linux';
    const launchFlags = isLinux
        ? [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-software-rasterizer',
            '--no-zygote',
            '--disable-extensions',
            '--disable-background-networking',
            '--disable-sync',
            '--mute-audio',
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-blink-features=AutomationControlled',
            `--window-size=${WIN_W},${WIN_H}`
        ]
        : CHROME_FLAGS;

    const chromeExe = isLinux ? '/usr/bin/google-chrome' : CHROME_PATH;
    if (!chromeExe || !fs.existsSync(chromeExe)) {
        throw new Error(`Google Chrome not found at ${chromeExe || 'default paths'}.`);
    }

    const connectOpts = isLinux
        ? {
            headless: false,
            turnstile: true,
            disableXvfb: true,
            args: launchFlags,
            customConfig: {
                chromePath: chromeExe,
                chromeFlags: launchFlags,
                port: 9222,
                logLevel: 'info'
            }
        }
        : {
            headless: false,
            turnstile: true,
            args: launchFlags,
            customConfig: {
                chromePath: chromeExe,
                chromeFlags: launchFlags,
                userDataDir: prepareProfileDir().dir,
                port: randInt(20000, 39000),
                logLevel: 'error'
            }
        };

    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            log(`${tag}:${reqId}`, `🤖 Launching Chrome (${chromeExe}) [attempt ${attempt}]...`);
            return await connect(connectOpts);
        } catch (err) {
            log(`${tag}-ERR:${reqId}`, `⚠️ Connect failed on attempt ${attempt}: ${err.message}`);
            if (attempt === 2) throw err;
            await delay(1500);
        }
    }
}

async function humanMove(page, targetX, targetY) {
    const steps = randInt(14, 28);
    const startX = randInt(120, Math.max(200, WIN_W - 200));
    const startY = randInt(120, Math.max(200, WIN_H - 200));

    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const jitterX = (Math.random() - 0.5) * 4;
        const jitterY = (Math.random() - 0.5) * 4;
        const x = startX + (targetX - startX) * ease + (i === steps ? 0 : jitterX);
        const y = startY + (targetY - startY) * ease + (i === steps ? 0 : jitterY);
        await page.mouse.move(x, y);
        await delay(randInt(8, 22));
    }
}

async function installPreloadHardening(client) {
    await client.send('Page.enable');

    await client.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `
            (() => {
                try {
                    Object.defineProperty(navigator, 'webdriver', {
                        get: () => undefined,
                        configurable: true
                    });
                } catch {}

                try {
                    Object.defineProperty(navigator, 'languages', {
                        get: () => ['en-US', 'en'],
                        configurable: true
                    });
                } catch {}

                try {
                    if (!window.chrome) window.chrome = { runtime: {} };
                } catch {}

                try {
                    if (!window.outerWidth) {
                        Object.defineProperty(window, 'outerWidth', {
                            get: () => window.innerWidth || 1366,
                            configurable: true
                        });
                    }
                    if (!window.outerHeight) {
                        Object.defineProperty(window, 'outerHeight', {
                            get: () => window.innerHeight || 768,
                            configurable: true
                        });
                    }
                } catch {}

                const scrub = (obj) => {
                    if (!obj) return;
                    for (const k of Object.getOwnPropertyNames(obj)) {
                        if (/^(\\$?cdc_|\\$wdc_|__playwright|__puppeteer|__selenium|__driver|__webdriver|domAutomation)/i.test(k)) {
                            try { delete obj[k]; } catch {}
                        }
                    }
                };
                scrub(window);
                scrub(document);

                try {
                    Object.defineProperty(window, 'DisableDevtool', {
                        configurable: true,
                        get() { return () => {}; },
                        set() {}
                    });
                } catch {}

                const origCreate = document.createElement.bind(document);
                document.createElement = function(tag) {
                    const el = origCreate(tag);
                    if (String(tag).toLowerCase() === 'meta') {
                        const origSet = el.setAttribute.bind(el);
                        el.setAttribute = function(name, val) {
                            if (String(name).toLowerCase() === 'http-equiv' && String(val).toLowerCase() === 'refresh') {
                                return;
                            }
                            return origSet(name, val);
                        };
                    }
                    return el;
                };

                const nativeOpen = window.open;
                window.open = function(url, target, features) {
                    if (
                        typeof url === 'string' &&
                        (
                            url.includes('cloudflarestorage') ||
                            url.includes('X-Amz') ||
                            url.includes('r2.dev') ||
                            url.includes('csplayer')
                        )
                    ) {
                        window.location.assign(url);
                        return window;
                    }
                    return null;
                };
            })();
        `
    });
}

async function clickRealDownloadButton(page, client, decoyIds, reqId, tag = 'BROWSER') {
    const decoyList = Array.from(decoyIds);
    const pageHost = new URL(page.url()).hostname;

    for (let attempt = 1; attempt <= 8; attempt++) {
        const scan = await page.evaluate((decoys, currentHost) => {
            const decoySet = new Set(decoys);

            // Neutralize full-screen invisible ad overlays before scanning
            for (const node of Array.from(document.querySelectorAll('div, a, iframe, section'))) {
                const s = getComputedStyle(node);
                const r = node.getBoundingClientRect();
                const id = (node.id || '').toLowerCase();
                const cls = (typeof node.className === 'string' ? node.className : '').toLowerCase();
                const isAdFrame = node.tagName === 'IFRAME' && !/turnstile|cloudflare/i.test(`${id} ${cls} ${node.src || ''}`);
                const isOverlay = (s.position === 'fixed' || s.position === 'sticky') &&
                    r.width > window.innerWidth * 0.6 &&
                    r.height > window.innerHeight * 0.6 &&
                    !node.closest('#dl-links');

                if (isAdFrame || isOverlay || /ad|ads|pop|banner|sponsor|vignette|interstitial/i.test(`${id} ${cls}`) && !node.closest('#dl-links')) {
                    if (node.tagName === 'IFRAME' || isOverlay) {
                        node.style.pointerEvents = 'none';
                        if (isOverlay && Number(s.opacity || 1) < 0.2) node.style.display = 'none';
                    }
                }
            }

            const rawNodes = Array.from(
                document.querySelectorAll(
                    '#dl-links a, #dl-links button, #dl-links [role="button"], .button.direct-download, a.direct-download, button.direct-download'
                )
            );

            const scored = [];

            for (const el of rawNodes) {
                const id = (el.id || '').trim();
                if (id && decoySet.has(id)) continue;

                const style = getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                const href = (el.getAttribute('href') || '').trim();
                const cls = typeof el.className === 'string' ? el.className : '';

                if (
                    style.display === 'none' ||
                    style.visibility === 'hidden' ||
                    style.pointerEvents === 'none' ||
                    Number(style.opacity || 1) < 0.25 ||
                    el.getAttribute('aria-hidden') === 'true' ||
                    rect.width < 45 ||
                    rect.height < 22 ||
                    rect.right < 0 ||
                    rect.bottom < 0
                ) {
                    continue;
                }

                // Reject external ad/tracking URLs
                if (href && /^https?:\/\//i.test(href)) {
                    try {
                        const h = new URL(href).hostname;
                        const sameSite = h === currentHost || h.endsWith('csplayer2.space') || h.includes('cloudflarestorage') || h.includes('r2.dev');
                        if (!sameSite) continue;
                    } catch {
                        continue;
                    }
                }

                const blob = `${id} ${cls} ${text} ${href}`.toLowerCase();
                if (/telegram|sponsor|promo|ads|adserver|popunder|fake|decoy|aff_|utm_|clickid|doubleclick|googlesyndication/.test(blob)) {
                    continue;
                }

                let score = 0;
                if (el.closest('#dl-links')) score += 60;
                if (/direct-download/.test(cls)) score += 50;
                if (/direct\s*download/i.test(text)) score += 45;
                if (/download\s*now|download/i.test(text)) score += 25;
                if (/r2|cloudflare|server|mirror|mp4|mkv|zip/i.test(blob)) score += 20;
                if (href && (href.startsWith('#') || href.startsWith('javascript:') || href.includes('csplayer2.space'))) score += 15;
                if (/fast|vip|turbo|cloud\s*dl|mirror\s*ad/i.test(text)) score -= 40;

                scored.push({
                    el,
                    score,
                    id: id || '(no-id)',
                    text: text || '(no-text)',
                    href
                });
            }

            scored.sort((a, b) => b.score - a.score);
            const best = scored[0];
            if (!best || best.score < 25) return { found: false };

            best.el.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = best.el.getBoundingClientRect();
            const cx = r.left + r.width * (0.35 + Math.random() * 0.3);
            const cy = r.top + r.height * (0.35 + Math.random() * 0.3);

            // Verify the element at center is the button itself or inside #dl-links
            const hit = document.elementFromPoint(cx, cy);
            if (hit && hit !== best.el && !best.el.contains(hit) && !hit.closest('#dl-links')) {
                return { found: false, blockedBy: hit.tagName };
            }

            return {
                found: true,
                score: best.score,
                id: best.id,
                text: best.text,
                href: best.href,
                x: cx,
                y: cy
            };
        }, decoyList, pageHost);

        if (scan.found) {
            log(`${tag}:${reqId}`, `🖱️  Clicking [${scan.id}] (score ${scan.score}): ${scan.text}`);
            await humanMove(page, scan.x, scan.y);
            await delay(randInt(100, 220));

            await client.send('Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: scan.x,
                y: scan.y,
                button: 'none'
            });
            await delay(randInt(60, 140));
            await client.send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: scan.x,
                y: scan.y,
                button: 'left',
                clickCount: 1
            });
            await delay(randInt(75, 165));
            await client.send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: scan.x,
                y: scan.y,
                button: 'left',
                clickCount: 1
            });

            return scan;
        }

        log(`${tag}:${reqId}`, `⏳ Scanning DL button... attempt ${attempt}/8${scan.blockedBy ? ` (blocked by ${scan.blockedBy})` : ''}`);
        await delay(randInt(1500, 2600));
    }

    return null;
}

function attachCaptureListeners(browser, page, client, reqId, getUrl, setUrl, tag = 'CAPTURE') {
    client.on('Browser.downloadWillBegin', (e) => {
        if (e.url && e.url.startsWith('http') && !getUrl()) {
            setUrl(e.url);
            log(`${tag}:${reqId}`, `🎯 CDP download URL captured.`);
        }
    });

    browser.on('targetcreated', async target => {
        try {
            const url = target.url();
            if (
                !getUrl() &&
                url &&
                (url.includes('X-Amz') || url.includes('cloudflarestorage') || url.includes('.r2.dev/'))
            ) {
                setUrl(url);
                log(`${tag}:${reqId}`, `🎯 Popup/Tab URL captured.`);
            } else if (url && !url.includes('csplayer2.space') && !url.includes('about:blank')) {
                const targetPage = await target.page().catch(() => null);
                if (targetPage) await targetPage.close().catch(() => {});
            }
        } catch {}
    });

    page.on('request', request => {
        const url = request.url();
        if (
            !getUrl() &&
            (
                url.includes('X-Amz-Credential') ||
                url.includes('cloudflarestorage.com') ||
                url.includes('X-Amz-Algorithm') ||
                url.includes('.r2.dev/')
            )
        ) {
            setUrl(url);
            log(`${tag}:${reqId}`, `🎯 R2/S3 URL captured.`);
        }
    });

    page.on('response', async response => {
        const url = response.url();
        const status = response.status();

        if ((url.includes('csplayer') || url.includes('drive') || url.includes('api')) && status >= 400) {
            log(`NET-ERR:${reqId}`, `${status} ${url}`);
        }

        if (getUrl()) return;

        const headers = response.headers();
        const location = headers.location || '';
        const contentDisposition = headers['content-disposition'] || '';
        const contentType = headers['content-type'] || '';

        if (
            status >= 300 &&
            status < 400 &&
            (
                location.includes('X-Amz') ||
                location.includes('cloudflarestorage') ||
                location.includes('r2.dev')
            )
        ) {
            setUrl(location);
            log(`${tag}:${reqId}`, `🎯 Redirect URL captured.`);
        } else if (contentDisposition.includes('attachment') && url.startsWith('http')) {
            setUrl(url);
            log(`${tag}:${reqId}`, `🎯 Attachment URL captured.`);
        } else if (contentType.includes('application/json') && status === 200) {
            try {
                const txt = await response.text();
                const match = txt.match(/https?:\/\/[^"'\s\\]+(?:cloudflarestorage|r2\.dev|X-Amz)[^"'\s\\]*/i);
                if (match?.[0]) {
                    setUrl(match[0].replace(/\\u0026/g, '&'));
                    log(`${tag}:${reqId}`, `🎯 JSON API URL captured.`);
                }
            } catch {}
        }
    });
}

// =========================================================================
// 2A. MOVIE SINGLE EXTRACTOR
// =========================================================================

async function getUltimateR2Link(driveUrl, reqId) {
    driveUrl = normalizeDriveUrl(driveUrl);
    const profile = process.platform === 'linux' ? { dir: null, cleanup: false } : prepareProfileDir();
    let browser;
    let ultimateMediaUrl = null;

    try {
        const connection = await launchRealChrome(reqId, 'BROWSER');
        browser = connection.browser;
        const page = connection.page;
        const client = await page.target().createCDPSession();

        await installPreloadHardening(client);
        attachCaptureListeners(
            browser,
            page,
            client,
            reqId,
            () => ultimateMediaUrl,
            (u) => { ultimateMediaUrl = u; },
            'CAPTURE'
        );

        log(`BROWSER:${reqId}`, `🌐 Opening: ${driveUrl}`);
        await page.goto(driveUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

        for (let i = 0; i < 20; i++) {
            if (ultimateMediaUrl) break;
            const title = await page.title().catch(() => '');
            if (title && !title.toLowerCase().includes('loading')) {
                log(`BROWSER:${reqId}`, `✅ Page ready: ${title}`);
                break;
            }
            await delay(randInt(800, 1400));
        }

        await page.mouse.wheel({ deltaY: randInt(90, 220) }).catch(() => {});
        await delay(randInt(1600, 3100));

        const clicked = await clickRealDownloadButton(page, client, DECOY_IDS, reqId, 'BROWSER');
        if (!clicked) {
            log(`BROWSER:${reqId}`, `⚠️ No real DL button candidate matched.`);
        }

        for (let second = 1; second <= 35; second++) {
            if (ultimateMediaUrl) {
                log(`BROWSER:${reqId}`, `🎉 R2 link captured after ${second}s.`);
                break;
            }
            if (second % 5 === 0) {
                log(`BROWSER:${reqId}`, `⏱️ Waiting... ${second}/35s`);
            }
            await delay(1000);
        }
    } catch (error) {
        log(`BROWSER-ERR:${reqId}`, `💥 Exception: ${error.stack || error.message}`);
    } finally {
        if (browser) {
            try { await browser.close(); } catch {}
        }
        if (profile.cleanup && profile.dir) {
            cleanupDirSafe(profile.dir);
        }
    }

    return ultimateMediaUrl;
}

// =========================================================================
// 2B. TV SHOW BATCH EXTRACTOR
// =========================================================================

async function extractTvBatchR2Links(tasks, reqId, batchSize = 4) {
    if (!tasks.length) return [];

    const profile = process.platform === 'linux' ? { dir: null, cleanup: false } : prepareProfileDir();
    let browser;
    const finalResults = [];

    try {
        const connection = await launchRealChrome(reqId, 'TV-BROWSER');
        browser = connection.browser;

        for (let i = 0; i < tasks.length; i += batchSize) {
            const batch = tasks.slice(i, i + batchSize);
            const batchNum = Math.floor(i / batchSize) + 1;
            log(`TV-BATCH:${reqId}`, `📦 Batch ${batchNum}: Opening ${batch.length} tabs...`);

            const tabStates = await Promise.all(batch.map(async (task) => {
                const state = { task, page: null, client: null, ultimateMediaUrl: null };
                try {
                    const page = await browser.newPage();
                    const client = await page.target().createCDPSession();
                    state.page = page;
                    state.client = client;

                    await installPreloadHardening(client);
                    attachCaptureListeners(
                        browser,
                        page,
                        client,
                        reqId,
                        () => state.ultimateMediaUrl,
                        (u) => { state.ultimateMediaUrl = u; },
                        'TV-CAPTURE'
                    );

                    const normalized = normalizeDriveUrl(task.driveUrl);
                    await page.goto(normalized, { waitUntil: 'domcontentloaded', timeout: 60000 });
                } catch (err) {
                    log(`TV-ERR:${reqId}`, `⚠️ [Load Error] ${task.name}: ${err.message}`);
                }
                return state;
            }));

            await delay(randInt(3000, 5000));

            for (const state of tabStates) {
                if (!state.page || !state.client || state.ultimateMediaUrl) continue;
                await state.page.bringToFront().catch(() => {});
                await clickRealDownloadButton(state.page, state.client, DECOY_IDS, reqId, 'TV-CLICK');
            }

            for (let sec = 1; sec <= 30; sec++) {
                if (tabStates.every(s => s.ultimateMediaUrl !== null)) {
                    log(`TV-BATCH:${reqId}`, `🎉 Batch ${batchNum} completed in ${sec}s.`);
                    break;
                }
                await delay(1000);
            }

            for (const state of tabStates) {
                if (state.page) {
                    try { await state.page.close(); } catch {}
                }
                finalResults.push({
                    season: state.task.season,
                    episode: state.task.episode,
                    title: state.task.title,
                    label: state.task.label,
                    size: state.task.size,
                    driveUrl: normalizeDriveUrl(state.task.driveUrl),
                    downloadUrl: state.ultimateMediaUrl || null,
                    success: Boolean(state.ultimateMediaUrl)
                });
            }
        }
    } catch (error) {
        log(`TV-BROWSER-ERR:${reqId}`, `💥 Batch Browser Exception: ${error.stack || error.message}`);
    } finally {
        if (browser) {
            try { await browser.close(); } catch {}
        }
        if (profile.cleanup && profile.dir) {
            cleanupDirSafe(profile.dir);
        }
    }

    finalResults.sort((a, b) => a.episode - b.episode);
    return finalResults;
}

// =========================================================================
// 3. API ENDPOINTS & FULL DOCUMENTATION GUIDE (/)
// =========================================================================

app.get('/', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;

    if (req.query.format === 'json') {
        return res.json({
            status: 'online',
            baseUrl,
            endpoints: {
                search: `${baseUrl}/search?q=spider-man`,
                infoAndQualities: `${baseUrl}/qualities?url=MOVIE_OR_TVSHOW_URL`,
                downloadMovieDriveUrl: `${baseUrl}/download?url=DRIVE_URL`,
                downloadMovieZtUrl: `${baseUrl}/download?ztUrl=ZT_URL`,
                downloadTvShowSeason: `${baseUrl}/download?url=TVSHOW_URL&season=1`
            }
        });
    }

    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CineSubz Bypass & Scraper API - Full Guide</title>
    <style>
        :root { --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #f8fafc; --muted: #94a3b8; --accent: #38bdf8; --green: #22c55e; --code-bg: #020617; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; padding: 2rem 1rem; }
        .container { max-width: 920px; margin: 0 auto; }
        header { border-bottom: 1px solid var(--border); padding-bottom: 1.5rem; margin-bottom: 2rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; }
        h1 { font-size: 1.75rem; color: var(--accent); }
        .badge { background: rgba(34, 197, 94, 0.15); color: var(--green); border: 1px solid rgba(34, 197, 94, 0.4); padding: 0.25rem 0.75rem; border-radius: 999px; font-size: 0.85rem; font-weight: 600; }
        .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 1.5rem; margin-bottom: 1.5rem; }
        .endpoint-header { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
        .method { background: var(--accent); color: #020617; font-weight: 700; padding: 0.2rem 0.6rem; border-radius: 6px; font-size: 0.85rem; }
        .path { font-family: monospace; font-size: 1.1rem; font-weight: 600; color: #e2e8f0; }
        p { color: var(--muted); margin-bottom: 1rem; }
        pre { background: var(--code-bg); border: 1px solid var(--border); padding: 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.88rem; color: #e2e8f0; margin-top: 0.5rem; margin-bottom: 1rem; }
        code { font-family: "Fira Code", Consolas, monospace; color: var(--accent); }
        .label { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); font-weight: 700; margin-top: 1rem; display: block; }
        table { width: 100%; border-collapse: collapse; margin: 0.75rem 0; font-size: 0.9rem; }
        th, td { text-align: left; padding: 0.6rem; border-bottom: 1px solid var(--border); }
        th { color: var(--accent); }
        .note { background: rgba(56, 189, 248, 0.1); border-left: 3px solid var(--accent); padding: 0.75rem 1rem; border-radius: 4px; font-size: 0.9rem; color: #cbd5e1; margin-bottom: 0.75rem; }
    </style>
</head>
<body>
<div class="container">
    <header>
        <div>
            <h1>🎬 CineSubz Scraper & R2 Bypass API</h1>
            <p style="margin:0; margin-top:4px;">Base URL: <code>${baseUrl}</code></p>
        </div>
        <span class="badge">● SYSTEM ONLINE (MOVIES + TV SHOWS)</span>
    </header>

    <div class="card">
        <div class="endpoint-header">
            <span class="method">GET</span>
            <span class="path">/search?q={query}</span>
        </div>
        <p>Search movies or TV series by name. Returns title, content type (<code>Movie</code> / <code>TV Series</code>), and page URL.</p>
        <table>
            <tr><th>Parameter</th><th>Required</th><th>Description</th></tr>
            <tr><td><code>q</code></td><td>Yes</td><td>Movie or TV series name to search (e.g., <code>loki</code>)</td></tr>
        </table>
        <span class="label">Example Request</span>
        <pre>${baseUrl}/search?q=loki</pre>
    </div>

    <div class="card">
        <div class="endpoint-header">
            <span class="method">GET</span>
            <span class="path">/qualities?url={movieOrTvUrl}</span>
            <span style="color:#94a3b8; font-size:0.85rem;">(Alias: <code>/info</code>)</span>
        </div>
        <p>Extracts full metadata (poster, synopsis, IMDb rating, cast). For <strong>Movies</strong>, resolves all ZT links into <code>driveUrl</code>. For <strong>TV Shows</strong>, extracts all <code>seasons</code> with ready-to-use <code>seasonDownloadUrl</code> links.</p>
        <table>
            <tr><th>Parameter</th><th>Required</th><th>Description</th></tr>
            <tr><td><code>url</code></td><td>Yes</td><td>Movie or TV Series page URL obtained from <code>/search</code></td></tr>
        </table>
        <span class="label">Example Request (TV Show)</span>
        <pre>${baseUrl}/info?url=https://cinesubz.lk/tvshows/loki-2021-sinhala-subtitles/</pre>
    </div>

    <div class="card">
        <div class="endpoint-header">
            <span class="method">GET</span>
            <span class="path">/download?url={driveUrl_ztUrl_or_tvShowUrl}</span>
        </div>
        <p>Automatically detects whether the input is a <strong>Movie link</strong> or a <strong>TV Show Season URL</strong> and extracts the final Cloudflare R2 direct download links.</p>
        <div class="note">
            <strong>TV Show Batch Mode:</strong> Pass a TV Show URL with <code>&season=1</code>. Resolves all episodes' ZT links in parallel first, then opens Chrome in 4-tab batches to extract all direct R2 links.
        </div>
        <table>
            <tr><th>Parameter</th><th>Required</th><th>Description</th></tr>
            <tr><td><code>url</code></td><td>Yes</td><td>Movie <code>driveUrl</code>, <code>ztUrl</code>, Episode URL, or TV Show URL</td></tr>
            <tr><td><code>season</code></td><td>Optional</td><td>Season number for TV Shows (defaults to Season 1)</td></tr>
        </table>
        <span class="label">Example TV Show Season Request</span>
        <pre>${baseUrl}/download?url=https://cinesubz.lk/tvshows/loki-2021-sinhala-subtitles/&season=1</pre>
    </div>
</div>
</body>
</html>`);
});

app.get('/search', async (req, res) => {
    const query = req.query.q;
    if (!query) {
        log(`WARN:${req.reqId}`, `Missing query parameter "q"`);
        return res.status(400).json({ success: false, error: 'Query parameter "q" is required' });
    }
    try {
        const results = await searchContent(query, req.reqId);
        res.json({ success: true, count: results.length, results });
    } catch (e) {
        log(`ERR:${req.reqId}`, `Search failed: ${e.message}`);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get(['/qualities', '/info'], async (req, res) => {
    const targetUrl = req.query.url;
    if (!targetUrl) {
        log(`WARN:${req.reqId}`, `Missing query parameter "url"`);
        return res.status(400).json({ success: false, error: 'Query parameter "url" is required' });
    }
    try {
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const data = await getPageInfoAndQualities(targetUrl, req.reqId, baseUrl, false);
        res.json({ success: true, ...data });
    } catch (e) {
        log(`ERR:${req.reqId}`, `Info/Qualities fetch failed: ${e.message}`);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/download', async (req, res) => {
    const inputUrl = req.query.url || req.query.driveUrl || req.query.ztUrl;
    if (!inputUrl) {
        log(`WARN:${req.reqId}`, `Missing URL parameter ("url", "driveUrl", or "ztUrl")`);
        return res.status(400).json({
            success: false,
            error: 'Provide either "url", "driveUrl", or "ztUrl" query parameter'
        });
    }

    try {
        if (inputUrl.includes('/tvshows/')) {
            const requestedSeason = parseInt(req.query.season, 10) || 1;
            const showData = await getPageInfoAndQualities(inputUrl, req.reqId, '', true);
            if (!showData.seasons || showData.seasons.length === 0) {
                return res.status(404).json({ success: false, error: 'No seasons or episodes found for this TV show' });
            }

            const selectedSeason = showData.seasons.find(s => s.season === requestedSeason) || showData.seasons[0];

            const resolvedEpisodes = await Promise.all(
                selectedSeason.episodes.map(async (ep) => {
                    const epInfo = await getPageInfoAndQualities(ep.url, req.reqId);
                    const validDownloads = (epInfo.downloads || []).filter(d => d.driveUrl);
                    if (!validDownloads.length) return null;

                    const chosenDl = validDownloads[0];
                    return {
                        season: ep.season,
                        episode: ep.episode,
                        title: ep.title,
                        label: chosenDl.label,
                        size: chosenDl.size,
                        name: `S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')} - ${ep.title}`,
                        driveUrl: chosenDl.driveUrl
                    };
                })
            );

            const tasksToProcess = resolvedEpisodes.filter(Boolean);
            if (!tasksToProcess.length) {
                return res.status(404).json({ success: false, error: 'Could not resolve any Drive links for this season' });
            }

            const episodeResults = await extractTvBatchR2Links(tasksToProcess, req.reqId, 4);

            return res.json({
                success: true,
                type: 'tvshow',
                title: showData.movie.title,
                season: selectedSeason.season,
                totalEpisodes: episodeResults.length,
                episodes: episodeResults
            });
        }

        if (inputUrl.includes('/episodes/')) {
            const epInfo = await getPageInfoAndQualities(inputUrl, req.reqId);
            const validDownloads = (epInfo.downloads || []).filter(d => d.driveUrl);
            if (!validDownloads.length) {
                return res.status(404).json({ success: false, error: 'No valid Drive links found for this episode' });
            }

            const chosenDl = validDownloads[0];
            const [epResult] = await extractTvBatchR2Links([{
                season: null,
                episode: 1,
                title: epInfo.movie.title,
                label: chosenDl.label,
                size: chosenDl.size,
                name: epInfo.movie.title,
                driveUrl: chosenDl.driveUrl
            }], req.reqId, 1);

            if (!epResult || !epResult.downloadUrl) {
                return res.status(500).json({ success: false, error: 'Failed to extract R2 link for episode' });
            }

            return res.json({
                success: true,
                type: 'episode',
                title: epInfo.movie.title,
                label: chosenDl.label,
                driveUrl: epResult.driveUrl,
                downloadUrl: epResult.downloadUrl
            });
        }

        let driveUrl = inputUrl;
        let inputType = 'driveUrl';

        const isAlreadyResolved = inputUrl.includes('csplayer') || inputUrl.includes('?ext=');

        if (!isAlreadyResolved) {
            inputType = 'ztUrl';
            driveUrl = await resolveZtLink(inputUrl, req.reqId);
            if (!driveUrl) {
                return res.status(404).json({ success: false, error: 'Failed to resolve ZT link' });
            }
        } else {
            driveUrl = normalizeDriveUrl(driveUrl);
        }

        const finalLink = await getUltimateR2Link(driveUrl, req.reqId);
        if (!finalLink) {
            return res.status(500).json({ success: false, error: 'Failed to extract R2 link' });
        }

        res.json({
            success: true,
            type: 'movie',
            inputType,
            driveUrl,
            downloadUrl: finalLink
        });
    } catch (e) {
        log(`ERR:${req.reqId}`, `Download pipeline failed: ${e.stack || e.message}`);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    log('SYSTEM', `🚀 Server running on port ${PORT} (Drive: ${DRIVE_HOST})`);
});
