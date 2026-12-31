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
const WIN_W = 1280;
const WIN_H = 720;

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

// =========================================================================
// LIVE PREVIEW STATE
// =========================================================================
const liveState = {
    active: false,
    reqId: null,
    currentUrl: '',
    status: 'Idle',
    lastClick: null,
    capturedUrl: null,
    frame: null,
    frameUpdatedAt: 0,
    logs: []
};

function pushLiveLog(tag, msg) {
    const time = new Date().toISOString().split('T')[1].split('.')[0];
    const line = `[${time}] [${tag}] ${msg}`;
    liveState.logs.push(line);
    if (liveState.logs.length > 80) liveState.logs.shift();
}

const log = (tag, msg) => {
    const time = new Date().toISOString().split('T')[1].split('.')[0];
    console.log(`[${time}] [${tag}] ${msg}`);
    pushLiveLog(tag, msg);
};

async function captureLiveFrame(page, reqId, label = '') {
    if (!page) return;
    try {
        const buf = await page.screenshot({ type: 'jpeg', quality: 65 });
        liveState.frame = buf;
        liveState.frameUpdatedAt = Date.now();
        liveState.currentUrl = page.url();
        if (label) liveState.status = label;
    } catch {}
}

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

function isPresignedR2Url(url) {
    if (!url || typeof url !== 'string' || !url.startsWith('http')) return false;
    const lower = url.toLowerCase();
    return (
        lower.includes('r2.cloudflarestorage.com') ||
        (lower.includes('cloudflarestorage.com') && lower.includes('x-amz-signature')) ||
        lower.includes('.r2.dev/')
    );
}

async function verifyLinkSizeOver200MB(candidateUrl, refererUrl, reqId, tag = 'VERIFY') {
    if (!candidateUrl || !candidateUrl.startsWith('http')) return { ok: false, url: candidateUrl };
    const minBytes = 200 * 1024 * 1024;
    const headers = {
        ...COMMON_HEADERS,
        ...(refererUrl ? { 'Referer': refererUrl } : {})
    };

    try {
        const headRes = await axios.head(candidateUrl, {
            headers,
            timeout: 15000,
            maxRedirects: 8,
            validateStatus: () => true
        });
        const finalUrl = headRes.request?.res?.responseUrl || candidateUrl;
        if (isPresignedR2Url(finalUrl)) {
            return { ok: true, url: finalUrl, bytes: null, reason: 'redirect-r2' };
        }
        const cl = Number(headRes.headers?.['content-length'] || 0);
        if (cl >= minBytes) {
            return { ok: true, url: finalUrl, bytes: cl, reason: 'head-size' };
        }
    } catch {}

    try {
        const getRes = await axios.get(candidateUrl, {
            headers: { ...headers, Range: 'bytes=0-1023' },
            responseType: 'stream',
            timeout: 15000,
            maxRedirects: 8,
            validateStatus: () => true
        });
        const finalUrl = getRes.request?.res?.responseUrl || candidateUrl;
        const contentRange = String(getRes.headers?.['content-range'] || '');
        const totalMatch = contentRange.match(/\/(\d+)$/);
        const totalBytes = totalMatch
            ? Number(totalMatch[1])
            : Number(getRes.headers?.['content-length'] || 0);
        getRes.data?.destroy?.();

        if (isPresignedR2Url(finalUrl)) {
            return { ok: true, url: finalUrl, bytes: totalBytes || null, reason: 'get-redirect-r2' };
        }
        if (totalBytes >= minBytes) {
            return { ok: true, url: finalUrl, bytes: totalBytes, reason: 'get-size' };
        }
        log(`${tag}:${reqId}`, `⚠️ Rejected link (<200MB): ${Math.round(totalBytes / 1024 / 1024)}MB`);
        return { ok: false, url: finalUrl, bytes: totalBytes, reason: 'too-small' };
    } catch (err) {
        log(`${tag}:${reqId}`, `⚠️ Verify failed: ${err.message}`);
        return { ok: false, url: candidateUrl, bytes: 0, reason: 'error' };
    }
}

app.use((req, res, next) => {
    const startTime = Date.now();
    const reqId = Math.random().toString(36).substring(2, 7).toUpperCase();
    req.reqId = reqId;
    if (!req.originalUrl.startsWith('/live')) {
        log(`REQ:${reqId}`, `➡️  Incoming ${req.method} ${req.originalUrl} | IP: ${req.ip}`);
    }
    res.on('finish', () => {
        if (!req.originalUrl.startsWith('/live')) {
            const duration = Date.now() - startTime;
            log(`RES:${reqId}`, `⬅️  Completed ${res.statusCode} in ${duration}ms`);
            console.log('-------------------------------------------------------------------------');
        }
    });
    next();
});

// =========================================================================
// LIVE PREVIEW ENDPOINTS
// =========================================================================

app.get('/live', (req, res) => {
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Live Browser Preview</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #090d16; color: #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 16px; }
  .top { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; background: #111827; border: 1px solid #1f2937; padding: 12px 16px; border-radius: 10px; margin-bottom: 14px; }
  .badge { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .on { background: rgba(34,197,94,.18); color: #4ade80; border: 1px solid rgba(34,197,94,.4); }
  .off { background: rgba(148,163,184,.18); color: #cbd5e1; border: 1px solid rgba(148,163,184,.3); }
  .grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 14px; }
  @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
  .card { background: #111827; border: 1px solid #1f2937; border-radius: 10px; overflow: hidden; }
  .card-h { padding: 10px 14px; border-bottom: 1px solid #1f2937; font-size: 13px; font-weight: 600; color: #38bdf8; display: flex; justify-content: space-between; }
  .screen { position: relative; background: #020617; aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; }
  .screen img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .dot { position: absolute; width: 22px; height: 22px; border: 3px solid #ef4444; background: rgba(239,68,68,.25); border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; display: none; box-shadow: 0 0 12px #ef4444; }
  .meta { padding: 10px 14px; font-size: 12px; color: #94a3b8; border-top: 1px solid #1f2937; word-break: break-all; }
  .logs { padding: 10px 14px; font-family: monospace; font-size: 12px; line-height: 1.5; max-height: 520px; overflow-y: auto; white-space: pre-wrap; color: #cbd5e1; }
  .url-box { color: #4ade80; font-weight: 600; margin-top: 4px; display: block; }
</style>
</head>
<body>
  <div class="top">
    <div>
      <strong>🎥 Live Chrome Preview</strong>
      <span id="statusText" style="margin-left:10px;color:#94a3b8;font-size:13px;">Idle</span>
    </div>
    <span id="activeBadge" class="badge off">IDLE</span>
  </div>
  <div class="grid">
    <div class="card">
      <div class="card-h">
        <span>Browser Viewport (1280×720)</span>
        <span id="clickInfo" style="color:#f87171;">No click yet</span>
      </div>
      <div class="screen">
        <img id="frame" src="/live/frame" alt="Waiting for browser frame..." />
        <div id="dot" class="dot"></div>
      </div>
      <div class="meta">
        <div><strong>Page URL:</strong> <span id="pageUrl">-</span></div>
        <div style="margin-top:6px;"><strong>Captured R2 URL:</strong> <span id="capturedUrl" class="url-box">-</span></div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><span>Live Logs</span><span id="reqId">-</span></div>
      <div id="logs" class="logs">Waiting for requests...</div>
    </div>
  </div>
<script>
  const frame = document.getElementById('frame');
  const dot = document.getElementById('dot');
  const statusText = document.getElementById('statusText');
  const activeBadge = document.getElementById('activeBadge');
  const clickInfo = document.getElementById('clickInfo');
  const pageUrl = document.getElementById('pageUrl');
  const capturedUrl = document.getElementById('capturedUrl');
  const logsEl = document.getElementById('logs');
  const reqIdEl = document.getElementById('reqId');

  async function poll() {
    try {
      const res = await fetch('/live/state', { cache: 'no-store' });
      const data = await res.json();
      statusText.textContent = data.status || 'Idle';
      reqIdEl.textContent = data.reqId || '-';
      pageUrl.textContent = data.currentUrl || '-';
      capturedUrl.textContent = data.capturedUrl || '-';
      activeBadge.textContent = data.active ? 'RUNNING' : 'IDLE';
      activeBadge.className = 'badge ' + (data.active ? 'on' : 'off');
      if (data.lastClick) {
        clickInfo.textContent = 'Clicked [' + data.lastClick.id + '] (' + Math.round(data.lastClick.x) + ',' + Math.round(data.lastClick.y) + ')';
        dot.style.left = ((data.lastClick.x / 1280) * 100) + '%';
        dot.style.top = ((data.lastClick.y / 720) * 100) + '%';
        dot.style.display = 'block';
      } else {
        clickInfo.textContent = 'No click yet';
        dot.style.display = 'none';
      }
      if (Array.isArray(data.logs) && data.logs.length) {
        logsEl.textContent = data.logs.join('\\n');
        logsEl.scrollTop = logsEl.scrollHeight;
      }
      frame.src = '/live/frame?t=' + Date.now();
    } catch {}
  }
  poll();
  setInterval(poll, 700);
</script>
</body>
</html>`);
});

app.get('/live/state', (req, res) => {
    res.json({
        active: liveState.active,
        reqId: liveState.reqId,
        currentUrl: liveState.currentUrl,
        status: liveState.status,
        lastClick: liveState.lastClick,
        capturedUrl: liveState.capturedUrl,
        frameUpdatedAt: liveState.frameUpdatedAt,
        logs: liveState.logs
    });
});

app.get('/live/frame', (req, res) => {
    if (!liveState.frame) {
        return res.status(204).end();
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(liveState.frame);
});

// =========================================================================
// SCRAPING & RESOLVING
// =========================================================================

async function searchContent(query, reqId) {
    const searchUrl = `https://cinesubz.lk/?s=${encodeURIComponent(query)}`;
    log(`SEARCH:${reqId}`, `🔍 Fetching URL: ${searchUrl}`);
    const { data } = await axios.get(searchUrl, {
        headers: { ...COMMON_HEADERS, 'Referer': 'https://cinesubz.lk/', 'Sec-Fetch-Site': 'none' },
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
            const type = url.includes('/tvshows/') ? 'TV Series' : (url.includes('/episodes/') ? 'Episode' : 'Movie');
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
            headers: { ...COMMON_HEADERS, 'Referer': refererUrl },
            timeout: 20000,
            maxRedirects: 10
        });
        const $ = cheerio.load(data);
        const rawLink = $('#link').attr('href');
        if (!rawLink) return null;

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
        return driveUrl;
    } catch (err) {
        log(`ZT-RESOLVE:${reqId}`, `⚠️ Failed to resolve ${ztLinkUrl}: ${err.message}`);
        return null;
    }
}

async function getPageInfoAndQualities(targetUrl, reqId, baseUrl = '', includeEpisodes = false) {
    if (!safeUrl(targetUrl)) throw new Error('Invalid content URL.');
    log(`INFO:${reqId}`, `🎞️  Fetching full details: ${targetUrl}`);
    const { data } = await axios.get(targetUrl, {
        headers: { ...COMMON_HEADERS, 'Referer': 'https://cinesubz.lk/' },
        timeout: 30000
    });
    const $ = cheerio.load(data);
    const schemaType = $('.content-info').attr('itemtype') || '';
    const isTvShow = targetUrl.includes('/tvshows/') || schemaType.includes('TVSeries') || $('#episodes-section').length > 0;
    const isEpisode = targetUrl.includes('/episodes/');

    const title = $('.details-title h3').first().text().trim() || $('meta[property="og:title"]').attr('content')?.trim() || 'Unknown Title';
    const tagline = $('.movie-tagline-box .tagline-text').first().text().trim() || null;
    let poster = extractRealThumbnail($('.content-poster img.poster-img').first()) || extractRealThumbnail($('.content-poster img').first()) || extractRealThumbnail($('.poster img').first());
    if (!poster) {
        const ogImage = $('meta[property="og:image"]').last().attr('content');
        if (ogImage && ogImage.startsWith('http') && !ogImage.includes('loho.png')) poster = ogImage.trim();
    }
    if (!poster) {
        $('script[type="application/ld+json"]').each((i, el) => {
            if (poster) return;
            try {
                const match = ($(el).html() || '').match(/"thumbnailUrl"\s*:\s*"([^"]+)"/);
                if (match && match[1]) poster = match[1].replace(/\\\//g, '/');
            } catch {}
        });
    }

    const descClone = $('.details-desc').first().clone();
    descClone.find('br').replaceWith('\n');
    const synopsis = descClone.text().split('\n').map(l => l.trim()).filter(Boolean).join('\n\n') || null;
    const imdbId = $('.imdb-data').attr('data-imdb') || null;
    const imdbMatch = $('.data-imdb').text().replace(/\s+/g, ' ').trim().match(/IMDb:\s*([\d.]+)/i);
    const imdbRating = imdbMatch ? imdbMatch[1] : null;
    const siteRating = $('.zt_rating_vgs').first().text().trim() || null;
    const qualityBadge = $('.details-data .data-quality').first().text().trim() || null;
    const duration = $('.details-data span[itemprop="duration"]').first().text().trim() || null;
    const releaseDate = $('meta[itemprop="dateCreated"]').attr('content')?.trim() || null;

    const genres = [];
    $('.details-genre a').each((i, el) => {
        const g = $(el).text().trim();
        if (g && !g.startsWith('#') && !genres.includes(g)) genres.push(g);
    });

    let director = null, year = null, subtitleBy = null, country = null;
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
        if (name) cast.push({ name, character });
    });

    const movieMeta = {
        title, tagline, url: targetUrl, poster, synopsis,
        details: { imdbId, imdbRating, siteRating, quality: qualityBadge, releaseDate, year, duration, director, subtitleBy, country, genres },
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
                if (epUrl) episodes.push({ season: seasonNum, episode: epNum, title: epTitle, url: epUrl });
            });
            if (episodes.length > 0) {
                const seasonData = {
                    season: seasonNum,
                    episodeCount: episodes.length,
                    seasonDownloadUrl: baseUrl ? `${baseUrl}/download?url=${encodeURIComponent(targetUrl)}&season=${seasonNum}` : null
                };
                if (includeEpisodes) seasonData.episodes = episodes;
                seasons.push(seasonData);
            }
        });
        return { type: 'tvshow', movie: movieMeta, seasons };
    }

    const rawQualities = [];
    $('.movie-download-link-item a, .download-link-item a').each((i, el) => {
        const ztUrl = $(el).attr('href');
        const metaText = $(el).find('.movie-download-meta, .download-meta').text().trim();
        if (ztUrl && metaText) {
            const parts = metaText.split('•').map(p => p.trim());
            rawQualities.push({ label: metaText, quality: parts[0] || metaText, size: parts[1] || null, language: parts[2] || null, ztUrl });
        }
    });

    const downloads = await Promise.all(
        rawQualities.map(async (item) => {
            const driveUrl = await resolveZtLink(item.ztUrl, reqId, targetUrl);
            return { ...item, driveUrl };
        })
    );

    return { type: isEpisode ? 'episode' : 'movie', movie: movieMeta, downloads };
}

// =========================================================================
// BROWSER LAUNCH & CLICK (NO REDIRECT BLOCKING)
// =========================================================================

async function launchRealChrome(reqId, tag = 'BROWSER') {
    const isLinux = process.platform === 'linux';
    const launchFlags = isLinux
        ? [
            '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
            '--disable-gpu', '--disable-software-rasterizer', '--no-zygote',
            '--disable-extensions', '--disable-background-networking', '--disable-sync',
            '--mute-audio', '--no-first-run', '--no-default-browser-check',
            '--disable-blink-features=AutomationControlled', `--window-size=${WIN_W},${WIN_H}`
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
            customConfig: { chromePath: chromeExe, chromeFlags: launchFlags, port: 9222, logLevel: 'info' }
        }
        : {
            headless: false,
            turnstile: true,
            args: launchFlags,
            customConfig: { chromePath: chromeExe, chromeFlags: launchFlags, userDataDir: prepareProfileDir().dir, port: randInt(20000, 39000), logLevel: 'error' }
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
    const steps = randInt(12, 22);
    const startX = randInt(120, WIN_W - 200);
    const startY = randInt(120, WIN_H - 200);
    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const x = startX + (targetX - startX) * ease + (i === steps ? 0 : (Math.random() - 0.5) * 3);
        const y = startY + (targetY - startY) * ease + (i === steps ? 0 : (Math.random() - 0.5) * 3);
        await page.mouse.move(x, y);
        await delay(randInt(8, 18));
    }
}

// Redirects are NOT blocked here — only webdriver masking
async function installPreloadHardening(client) {
    await client.send('Page.enable');
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `
            (() => {
                try { Object.defineProperty(navigator, 'webdriver', { get: () => undefined, configurable: true }); } catch {}
                try { Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'], configurable: true }); } catch {}
                try { if (!window.chrome) window.chrome = { runtime: {} }; } catch {}
                try { Object.defineProperty(window, 'DisableDevtool', { configurable: true, get() { return () => {}; }, set() {} }); } catch {}
            })();
        `
    });
}

async function clickRealDownloadButton(page, client, decoyIds, reqId, tag = 'BROWSER') {
    const decoyList = Array.from(decoyIds);
    for (let attempt = 1; attempt <= 6; attempt++) {
        const scan = await page.evaluate((decoys) => {
            const decoySet = new Set(decoys);
            const rawNodes = Array.from(document.querySelectorAll('#dl-links a, #dl-links button, a.direct-download, button.direct-download'));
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
                ) continue;
                const blob = `${id} ${cls} ${text} ${href}`.toLowerCase();
                if (/telegram|sponsor|promo|ads|adserver|popunder|fake|decoy/.test(blob)) continue;
                let score = 0;
                if (el.closest('#dl-links')) score += 40;
                if (/direct-download/.test(cls)) score += 35;
                if (/direct\s*download\s*server\s*1/i.test(text)) score += 35;
                else if (/direct\s*download|download\s*now|download/i.test(text)) score += 25;
                if (/r2|cloudflare|server|mirror|mp4|mkv|zip/i.test(blob)) score += 20;
                if (href && !href.startsWith('#') && !href.startsWith('javascript:')) score += 15;
                if (/fast|vip|turbo/i.test(text)) score -= 25;
                scored.push({ el, score, id: id || '(no-id)', text: text || '(no-text)', href });
            }
            scored.sort((a, b) => b.score - a.score);
            const best = scored[0];
            if (!best) return { found: false, total: rawNodes.length };
            best.el.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = best.el.getBoundingClientRect();
            return {
                found: true,
                total: rawNodes.length,
                score: best.score,
                id: best.id,
                text: best.text,
                href: best.href,
                x: r.left + r.width / 2,
                y: r.top + r.height / 2
            };
        }, decoyList);

        if (scan.found) {
            liveState.lastClick = { id: scan.id, text: scan.text, x: scan.x, y: scan.y, href: scan.href };
            await captureLiveFrame(page, reqId, `Clicking ${scan.text}`);
            log(`${tag}:${reqId}`, `🖱️  Clicking [${scan.id}] (score ${scan.score}): ${scan.text} -> ${scan.href || '(js)'}`);
            await humanMove(page, scan.x, scan.y);
            await delay(randInt(100, 220));
            await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: scan.x, y: scan.y, button: 'left', clickCount: 1 });
            await delay(randInt(75, 165));
            await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: scan.x, y: scan.y, button: 'left', clickCount: 1 });
            await delay(700);
            await captureLiveFrame(page, reqId, `Clicked ${scan.text}`);
            return scan;
        }
        await captureLiveFrame(page, reqId, `Scanning buttons (${attempt}/6)...`);
        await delay(randInt(1400, 2200));
    }
    return null;
}

function attachCaptureListeners(browser, page, client, reqId, getUrl, setUrl, tag = 'CAPTURE') {
    const acceptCandidate = async (candidateUrl, sourceLabel) => {
        if (!candidateUrl || getUrl()) return;
        if (isPresignedR2Url(candidateUrl)) {
            setUrl(candidateUrl);
            liveState.capturedUrl = candidateUrl;
            log(`${tag}:${reqId}`, `🎯 ${sourceLabel} R2 URL captured.`);
            return;
        }
        const check = await verifyLinkSizeOver200MB(candidateUrl, page.url(), reqId, tag);
        if (check.ok && !getUrl()) {
            setUrl(check.url);
            liveState.capturedUrl = check.url;
            log(`${tag}:${reqId}`, `🎯 ${sourceLabel} verified (${check.reason}).`);
        }
    };

    client.on('Browser.downloadWillBegin', (e) => {
        if (e.url && e.url.startsWith('http')) void acceptCandidate(e.url, 'CDP');
    });

    browser.on('targetcreated', async target => {
        try {
            const url = target.url();
            if (url && url.startsWith('http')) await acceptCandidate(url, 'Popup/Tab');
        } catch {}
    });

    page.on('request', request => {
        const url = request.url();
        if (isPresignedR2Url(url) && !getUrl()) {
            setUrl(url);
            liveState.capturedUrl = url;
            log(`${tag}:${reqId}`, `🎯 R2/S3 request URL captured.`);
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

        if (status >= 300 && status < 400 && location) {
            await acceptCandidate(location, 'Redirect');
        } else if (contentDisposition.includes('attachment') && url.startsWith('http')) {
            await acceptCandidate(url, 'Attachment');
        } else if (contentType.includes('application/json') && status === 200) {
            try {
                const txt = await response.text();
                const match = txt.match(/https?:\/\/[^"'\s\\]+(?:r2\.cloudflarestorage\.com|cloudflarestorage\.com|r2\.dev|X-Amz-Signature)[^"'\s\\]*/i);
                if (match?.[0]) await acceptCandidate(match[0].replace(/\\u0026/g, '&'), 'JSON');
            } catch {}
        }
    });
}

async function getUltimateR2Link(driveUrl, reqId) {
    driveUrl = normalizeDriveUrl(driveUrl);
    const profile = process.platform === 'linux' ? { dir: null, cleanup: false } : prepareProfileDir();
    let browser;
    let ultimateMediaUrl = null;

    liveState.active = true;
    liveState.reqId = reqId;
    liveState.currentUrl = driveUrl;
    liveState.status = 'Launching Chrome...';
    liveState.lastClick = null;
    liveState.capturedUrl = null;

    try {
        const connection = await launchRealChrome(reqId, 'BROWSER');
        browser = connection.browser;
        const page = connection.page;
        await page.setViewport({ width: WIN_W, height: WIN_H });
        const client = await page.target().createCDPSession();

        await installPreloadHardening(client);
        attachCaptureListeners(browser, page, client, reqId, () => ultimateMediaUrl, (u) => { ultimateMediaUrl = u; }, 'CAPTURE');

        log(`BROWSER:${reqId}`, `🌐 Opening: ${driveUrl}`);
        await page.goto(driveUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await captureLiveFrame(page, reqId, 'Page loaded');

        for (let i = 0; i < 20; i++) {
            if (ultimateMediaUrl) break;
            const title = await page.title().catch(() => '');
            await captureLiveFrame(page, reqId, `Waiting for page (${i + 1}s)...`);
            if (title && !title.toLowerCase().includes('loading')) {
                log(`BROWSER:${reqId}`, `✅ Page ready: ${title}`);
                break;
            }
            await delay(randInt(800, 1400));
        }

        await page.mouse.wheel({ deltaY: randInt(90, 220) }).catch(() => {});
        await delay(randInt(1400, 2600));
        await captureLiveFrame(page, reqId, 'Ready to click');

        await clickRealDownloadButton(page, client, DECOY_IDS, reqId, 'BROWSER');

        for (let second = 1; second <= 45; second++) {
            await captureLiveFrame(page, reqId, `Polling for R2 URL (${second}/45s)...`);
            if (ultimateMediaUrl) {
                log(`BROWSER:${reqId}`, `🎉 R2 link captured after ${second}s.`);
                liveState.status = 'Captured R2 URL!';
                break;
            }
            if (second % 10 === 0) {
                await clickRealDownloadButton(page, client, DECOY_IDS, reqId, 'BROWSER-RETRY');
            }
            await delay(1000);
        }
    } catch (error) {
        log(`BROWSER-ERR:${reqId}`, `💥 Exception: ${error.stack || error.message}`);
        liveState.status = `Error: ${error.message}`;
    } finally {
        liveState.active = false;
        if (browser) { try { await browser.close(); } catch {} }
        if (profile.cleanup && profile.dir) cleanupDirSafe(profile.dir);
    }

    return ultimateMediaUrl;
}

async function extractTvBatchR2Links(tasks, reqId, batchSize = 4) {
    if (!tasks.length) return [];
    const profile = process.platform === 'linux' ? { dir: null, cleanup: false } : prepareProfileDir();
    let browser;
    const finalResults = [];

    liveState.active = true;
    liveState.reqId = reqId;
    liveState.status = 'Running TV batch...';

    try {
        const connection = await launchRealChrome(reqId, 'TV-BROWSER');
        browser = connection.browser;

        for (let i = 0; i < tasks.length; i += batchSize) {
            const batch = tasks.slice(i, i + batchSize);
            const tabStates = await Promise.all(batch.map(async (task) => {
                const state = { task, page: null, client: null, ultimateMediaUrl: null };
                try {
                    const page = await browser.newPage();
                    await page.setViewport({ width: WIN_W, height: WIN_H });
                    const client = await page.target().createCDPSession();
                    state.page = page;
                    state.client = client;
                    await installPreloadHardening(client);
                    attachCaptureListeners(browser, page, client, reqId, () => state.ultimateMediaUrl, (u) => { state.ultimateMediaUrl = u; }, 'TV-CAPTURE');
                    await page.goto(normalizeDriveUrl(task.driveUrl), { waitUntil: 'domcontentloaded', timeout: 60000 });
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

            for (let sec = 1; sec <= 35; sec++) {
                if (tabStates.every(s => s.ultimateMediaUrl !== null)) break;
                await delay(1000);
            }

            for (const state of tabStates) {
                if (state.page) { try { await state.page.close(); } catch {} }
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
    } finally {
        liveState.active = false;
        if (browser) { try { await browser.close(); } catch {} }
        if (profile.cleanup && profile.dir) cleanupDirSafe(profile.dir);
    }

    finalResults.sort((a, b) => a.episode - b.episode);
    return finalResults;
}

app.get('/', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({
        status: 'online',
        baseUrl,
        livePreview: `${baseUrl}/live`,
        endpoints: {
            search: `${baseUrl}/search?q=spider-man`,
            infoAndQualities: `${baseUrl}/qualities?url=MOVIE_OR_TVSHOW_URL`,
            download: `${baseUrl}/download?url=DRIVE_URL_OR_ZT_URL_OR_TVSHOW_URL`
        }
    });
});

app.get('/search', async (req, res) => {
    const query = req.query.q;
    if (!query) return res.status(400).json({ success: false, error: 'Query parameter "q" is required' });
    try {
        const results = await searchContent(query, req.reqId);
        res.json({ success: true, count: results.length, results });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get(['/qualities', '/info'], async (req, res) => {
    const targetUrl = req.query.url;
    if (!targetUrl) return res.status(400).json({ success: false, error: 'Query parameter "url" is required' });
    try {
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const data = await getPageInfoAndQualities(targetUrl, req.reqId, baseUrl, false);
        res.json({ success: true, ...data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/download', async (req, res) => {
    const inputUrl = req.query.url || req.query.driveUrl || req.query.ztUrl;
    if (!inputUrl) return res.status(400).json({ success: false, error: 'Provide "url", "driveUrl", or "ztUrl"' });

    try {
        if (inputUrl.includes('/tvshows/')) {
            const requestedSeason = parseInt(req.query.season, 10) || 1;
            const showData = await getPageInfoAndQualities(inputUrl, req.reqId, '', true);
            const selectedSeason = showData.seasons.find(s => s.season === requestedSeason) || showData.seasons[0];
            const resolvedEpisodes = await Promise.all(
                selectedSeason.episodes.map(async (ep) => {
                    const epInfo = await getPageInfoAndQualities(ep.url, req.reqId);
                    const validDownloads = (epInfo.downloads || []).filter(d => d.driveUrl);
                    if (!validDownloads.length) return null;
                    const chosenDl = validDownloads[0];
                    return {
                        season: ep.season, episode: ep.episode, title: ep.title,
                        label: chosenDl.label, size: chosenDl.size,
                        name: `S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')} - ${ep.title}`,
                        driveUrl: chosenDl.driveUrl
                    };
                })
            );
            const tasksToProcess = resolvedEpisodes.filter(Boolean);
            const episodeResults = await extractTvBatchR2Links(tasksToProcess, req.reqId, 4);
            return res.json({ success: true, type: 'tvshow', title: showData.movie.title, season: selectedSeason.season, totalEpisodes: episodeResults.length, episodes: episodeResults });
        }

        if (inputUrl.includes('/episodes/')) {
            const epInfo = await getPageInfoAndQualities(inputUrl, req.reqId);
            const validDownloads = (epInfo.downloads || []).filter(d => d.driveUrl);
            if (!validDownloads.length) return res.status(404).json({ success: false, error: 'No valid Drive links found' });
            const chosenDl = validDownloads[0];
            const [epResult] = await extractTvBatchR2Links([{
                season: null, episode: 1, title: epInfo.movie.title, label: chosenDl.label, size: chosenDl.size, name: epInfo.movie.title, driveUrl: chosenDl.driveUrl
            }], req.reqId, 1);
            if (!epResult?.downloadUrl) return res.status(500).json({ success: false, error: 'Failed to extract R2 link' });
            return res.json({ success: true, type: 'episode', title: epInfo.movie.title, label: chosenDl.label, driveUrl: epResult.driveUrl, downloadUrl: epResult.downloadUrl });
        }

        let driveUrl = inputUrl;
        let inputType = 'driveUrl';
        const isAlreadyResolved = inputUrl.includes('csplayer') || inputUrl.includes('?ext=');
        if (!isAlreadyResolved) {
            inputType = 'ztUrl';
            driveUrl = await resolveZtLink(inputUrl, req.reqId);
            if (!driveUrl) return res.status(404).json({ success: false, error: 'Failed to resolve ZT link' });
        } else {
            driveUrl = normalizeDriveUrl(driveUrl);
        }

        const finalLink = await getUltimateR2Link(driveUrl, req.reqId);
        if (!finalLink) return res.status(500).json({ success: false, error: 'Failed to extract R2 link' });

        res.json({ success: true, type: 'movie', inputType, driveUrl, downloadUrl: finalLink });
    } catch (e) {
        log(`ERR:${req.reqId}`, `Download pipeline failed: ${e.stack || e.message}`);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    log('SYSTEM', `🚀 Server running on port ${PORT} | Live Preview: /live`);
});
