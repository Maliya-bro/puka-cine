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

let liveCursor = { x: Math.round(WIN_W / 2), y: Math.round(WIN_H / 2), visible: false };

function pushLiveLog(tag, msg) {
    const time = new Date().toISOString().split('T')[1].split('.')[0];
    liveState.logs.push(`[${time}] [${tag}] ${msg}`);
    if (liveState.logs.length > 100) liveState.logs.shift();
}

const log = (tag, msg) => {
    const time = new Date().toISOString().split('T')[1].split('.')[0];
    console.log(`[${time}] [${tag}] ${msg}`);
    pushLiveLog(tag, msg);
};

async function startScreencast(client, page, reqId) {
    try {
        await client.send('Page.startScreencast', {
            format: 'jpeg',
            quality: 60,
            maxWidth: 1280,
            maxHeight: 720,
            everyNthFrame: 1
        });
        client.on('Page.screencastFrame', async (evt) => {
            try {
                liveState.frame = Buffer.from(evt.data, 'base64');
                liveState.frameUpdatedAt = Date.now();
                liveState.currentUrl = page.url();
                await client.send('Page.screencastFrameAck', { sessionId: evt.sessionId });
            } catch {}
        });
    } catch (e) {
        log(`LIVE:${reqId}`, `Screencast fallback: ${e.message}`);
    }
}

async function captureLiveFrame(page, reqId, label = '') {
    if (label) liveState.status = label;
    if (!page) return;
    try {
        liveState.currentUrl = page.url();
        const buf = await page.screenshot({ type: 'jpeg', quality: 60 });
        if (buf && buf.length > 500) {
            liveState.frame = buf;
            liveState.frameUpdatedAt = Date.now();
        }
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
    if (lower.includes('zedacloud.xyz')) return false;
    return (
        lower.includes('r2.cloudflarestorage.com') ||
        (lower.includes('cloudflarestorage.com') && lower.includes('x-amz-signature')) ||
        lower.includes('.r2.dev/')
    );
}

async function verifyLinkSizeOver200MB(candidateUrl, refererUrl, reqId, tag = 'VERIFY') {
    if (!candidateUrl || !candidateUrl.startsWith('http')) return { ok: false, url: candidateUrl };
    const lower = candidateUrl.toLowerCase();
    if (lower.includes('zedacloud.xyz')) {
        log(`${tag}:${reqId}`, `⚠️ Rejected zedacloud link`);
        return { ok: false, url: candidateUrl, bytes: 0, reason: 'zedacloud' };
    }

    const minBytes = 200 * 1024 * 1024;
    const headers = {
        ...COMMON_HEADERS,
        ...(refererUrl ? { 'Referer': refererUrl } : {})
    };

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

        if (isPresignedR2Url(finalUrl) && totalBytes >= minBytes) {
            return { ok: true, url: finalUrl, bytes: totalBytes, reason: 'r2+200mb' };
        }
        if (isPresignedR2Url(finalUrl) && totalBytes === 0) {
            return { ok: true, url: finalUrl, bytes: null, reason: 'r2-no-size' };
        }
        if (totalBytes >= minBytes) {
            return { ok: true, url: finalUrl, bytes: totalBytes, reason: '200mb+' };
        }
        log(`${tag}:${reqId}`, `⚠️ Rejected (${Math.round(totalBytes / 1024 / 1024)}MB < 200MB): ${finalUrl.slice(0, 80)}`);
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
  .dot { position: absolute; width: 22px; height: 22px; border: 3px solid #ef4444; background: rgba(239,68,68,.25); border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; display: none; box-shadow: 0 0 12px #ef4444; transition: left 60ms linear, top 60ms linear; }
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
  let lastTs = 0;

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
      if (data.cursor && data.cursor.visible) {
        clickInfo.textContent = (data.lastClick ? 'Target [' + data.lastClick.id + '] ' : '') + '(' + Math.round(data.cursor.x) + ',' + Math.round(data.cursor.y) + ')';
        dot.style.left = ((data.cursor.x / 1280) * 100) + '%';
        dot.style.top = ((data.cursor.y / 720) * 100) + '%';
        dot.style.display = 'block';
      } else if (data.lastClick) {
        clickInfo.textContent = 'Clicked [' + data.lastClick.id + '] (' + Math.round(data.lastClick.x) + ',' + Math.round(data.lastClick.y) + ')';
        dot.style.left = ((data.lastClick.x / 1280) * 100) + '%';
        dot.style.top = ((data.lastClick.y / 720) * 100) + '%';
        dot.style.display = 'block';
      }
      if (Array.isArray(data.logs) && data.logs.length) {
        logsEl.textContent = data.logs.join('\\n');
        logsEl.scrollTop = logsEl.scrollHeight;
      }
      if (data.frameUpdatedAt && data.frameUpdatedAt !== lastTs) {
        lastTs = data.frameUpdatedAt;
        const nextImg = new Image();
        nextImg.onload = () => { frame.src = nextImg.src; };
        nextImg.src = '/live/frame?t=' + data.frameUpdatedAt;
      }
    } catch {}
  }
  poll();
  setInterval(poll, 220);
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
        cursor: liveCursor,
        lastClick: liveState.lastClick,
        capturedUrl: liveState.capturedUrl,
        frameUpdatedAt: liveState.frameUpdatedAt,
        logs: liveState.logs
    });
});

app.get('/live/frame', (req, res) => {
    if (!liveState.frame) return res.status(204).end();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(liveState.frame);
});

async function searchContent(query, reqId) {
    const searchUrl = `https://cinesubz.lk/?s=${encodeURIComponent(query)}`;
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
    return results;
}

async function resolveZtLink(ztLinkUrl, reqId, refererUrl = 'https://cinesubz.lk/') {
    if (!safeUrl(ztLinkUrl)) return null;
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
    } catch {
        return null;
    }
}

async function getPageInfoAndQualities(targetUrl, reqId, baseUrl = '', includeEpisodes = false) {
    if (!safeUrl(targetUrl)) throw new Error('Invalid content URL.');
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
            if (attempt === 2) throw err;
            await delay(1500);
        }
    }
}

async function glideRealMouse(client, targetX, targetY) {
    const startX = liveCursor.visible ? liveCursor.x : randInt(140, WIN_W - 220);
    const startY = liveCursor.visible ? liveCursor.y : randInt(140, WIN_H - 220);

    const ctrlX = (startX + targetX) / 2 + randInt(-140, 140);
    const ctrlY = (startY + targetY) / 2 + randInt(-110, 110);
    const steps = randInt(24, 38);

    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const bx = inv * inv * startX + 2 * inv * t * ctrlX + t * t * targetX;
        const by = inv * inv * startY + 2 * inv * t * ctrlY + t * t * targetY;

        const x = Math.max(2, Math.min(WIN_W - 2, (startX + (bx - startX) * ease) + (i === steps ? 0 : (Math.random() - 0.5) * 4)));
        const y = Math.max(2, Math.min(WIN_H - 2, (startY + (by - startY) * ease) + (i === steps ? 0 : (Math.random() - 0.5) * 4)));

        await client.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: Math.round(x),
            y: Math.round(y),
            button: 'none'
        });

        liveCursor = { x: Math.round(x), y: Math.round(y), visible: true };
        await delay(randInt(10, 24));
    }
}

async function realMouseClick(page, client, x, y, meta, reqId, tag = 'BROWSER') {
    const tx = Math.round(x);
    const ty = Math.round(y);

    liveState.lastClick = { id: meta.id, text: meta.text, x: tx, y: ty, href: meta.href };
    await glideRealMouse(client, tx, ty);
    await captureLiveFrame(page, reqId, `Hovering ${meta.text}`);
    await delay(randInt(120, 240));

    await client.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: tx,
        y: ty,
        button: 'left',
        clickCount: 1,
        buttons: 1
    });
    await delay(randInt(85, 175));
    await client.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: tx,
        y: ty,
        button: 'left',
        clickCount: 1,
        buttons: 0
    });

    log(`${tag}:${reqId}`, `🖱️  Real mouse click at (${tx}, ${ty}) -> [${meta.id}] ${meta.text}`);
    await delay(650);
    await captureLiveFrame(page, reqId, `Clicked ${meta.text}`);
}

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
                    rect.width < 60 ||
                    rect.height < 26 ||
                    rect.right < 0 ||
                    rect.bottom < 0
                ) continue;
                const blob = `${id} ${cls} ${text} ${href}`.toLowerCase();
                if (/telegram|sponsor|promo|ads|adserver|popunder|fake|decoy|zedacloud/.test(blob)) continue;
                let score = 0;
                if (el.closest('#dl-links')) score += 60;
                if (/direct-download/.test(cls)) score += 45;
                if (/direct\s*download\s*server\s*1/i.test(text)) score += 50;
                else if (/direct\s*download|download\s*now/i.test(text)) score += 30;
                if (/r2|cloudflare/i.test(blob)) score += 25;
                if (href && !href.startsWith('#') && !href.startsWith('javascript:')) score += 15;
                scored.push({ el, score, id: id || '(no-id)', text: text || '(no-text)', href });
            }
            scored.sort((a, b) => b.score - a.score);
            const best = scored[0];
            if (!best) return { found: false };
            best.el.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = best.el.getBoundingClientRect();
            return {
                found: true,
                score: best.score,
                id: best.id,
                text: best.text,
                href: best.href,
                x: r.left + r.width / 2,
                y: r.top + r.height / 2
            };
        }, decoyList);

        if (scan.found) {
            await realMouseClick(page, client, scan.x, scan.y, scan, reqId, tag);
            return scan;
        }
        await captureLiveFrame(page, reqId, `Scanning buttons (${attempt}/6)...`);
        await delay(randInt(1400, 2200));
    }
    return null;
}

function attachCaptureListeners(browser, page, client, reqId, getUrl, setUrl, setFallback, tag = 'CAPTURE') {
    const acceptCandidate = async (candidateUrl, sourceLabel) => {
        if (!candidateUrl || getUrl()) return;
        if (isPresignedR2Url(candidateUrl)) {
            setUrl(candidateUrl);
            liveState.capturedUrl = candidateUrl;
            log(`${tag}:${reqId}`, `🎯 ${sourceLabel} R2 URL captured.`);
            return;
        }
        const check = await verifyLinkSizeOver200MB(candidateUrl, page.url(), reqId, tag);
        if (check.ok) {
            if (isPresignedR2Url(check.url) && !getUrl()) {
                setUrl(check.url);
                liveState.capturedUrl = check.url;
                log(`${tag}:${reqId}`, `🎯 ${sourceLabel} verified R2 URL captured.`);
            } else if (setFallback) {
                setFallback(check.url);
                log(`${tag}:${reqId}`, `ℹ️ Saved verified fallback URL (${check.reason}).`);
            }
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
    let fallbackMediaUrl = null;

    liveState.active = true;
    liveState.reqId = reqId;
    liveState.currentUrl = driveUrl;
    liveState.status = 'Launching Chrome...';
    liveState.lastClick = null;
    liveState.capturedUrl = null;
    liveCursor.visible = false;

    try {
        const connection = await launchRealChrome(reqId, 'BROWSER');
        browser = connection.browser;
        const page = connection.page;
        await page.setViewport({ width: WIN_W, height: WIN_H });
        const client = await page.target().createCDPSession();

        await installPreloadHardening(client);
        await startScreencast(client, page, reqId);
        attachCaptureListeners(
            browser,
            page,
            client,
            reqId,
            () => ultimateMediaUrl,
            (u) => { ultimateMediaUrl = u; },
            (u) => { if (!fallbackMediaUrl) fallbackMediaUrl = u; },
            'CAPTURE'
        );

        log(`BROWSER:${reqId}`, `🌐 Opening: ${driveUrl}`);
        await page.goto(driveUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await captureLiveFrame(page, reqId, 'Page loaded');

        for (let i = 0; i < 20; i++) {
            if (ultimateMediaUrl) break;
            const title = await page.title().catch(() => '');
            if (title && !title.toLowerCase().includes('loading')) break;
            await delay(randInt(800, 1400));
        }

        await page.mouse.wheel({ deltaY: randInt(90, 220) }).catch(() => {});
        await delay(randInt(1400, 2400));

        await clickRealDownloadButton(page, client, DECOY_IDS, reqId, 'BROWSER');

        for (let second = 1; second <= 45; second++) {
            if (ultimateMediaUrl) {
                liveState.status = 'Captured R2 URL!';
                break;
            }
            if (second % 10 === 0) {
                await clickRealDownloadButton(page, client, DECOY_IDS, reqId, 'BROWSER-RETRY');
            }
            await delay(1000);
        }

        if (!ultimateMediaUrl && fallbackMediaUrl) {
            ultimateMediaUrl = fallbackMediaUrl;
            liveState.capturedUrl = fallbackMediaUrl;
            liveState.status = 'Captured verified fallback URL!';
            log(`BROWSER:${reqId}`, `⚠️ Using verified fallback URL.`);
        }
    } catch (error) {
        log(`BROWSER-ERR:${reqId}`, `💥 Exception: ${error.message}`);
        liveState.status = `Error: ${error.message}`;
    } finally {
        liveState.active = false;
        liveCursor.visible = false;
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
                const state = { task, page: null, client: null, ultimateMediaUrl: null, fallbackMediaUrl: null };
                try {
                    const page = await browser.newPage();
                    await page.setViewport({ width: WIN_W, height: WIN_H });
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
                        (u) => { if (!state.fallbackMediaUrl) state.fallbackMediaUrl = u; },
                        'TV-CAPTURE'
                    );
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
                const chosenUrl = state.ultimateMediaUrl || state.fallbackMediaUrl || null;
                finalResults.push({
                    season: state.task.season, episode: state.task.episode, title: state.task.title,
                    label: state.task.label, size: state.task.size,
                    driveUrl: normalizeDriveUrl(state.task.driveUrl),
                    downloadUrl: chosenUrl,
                    success: Boolean(chosenUrl)
                });
            }
        }
    } finally {
        liveState.active = false;
        liveCursor.visible = false;
        if (browser) { try { await browser.close(); } catch {} }
        if (profile.cleanup && profile.dir) cleanupDirSafe(profile.dir);
    }

    finalResults.sort((a, b) => a.episode - b.episode);
    return finalResults;
}

app.get('/', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({ status: 'online', baseUrl, livePreview: `${baseUrl}/live` });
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
        log(`ERR:${req.reqId}`, `Download pipeline failed: ${e.message}`);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    log('SYSTEM', `🚀 Server running on port ${PORT} | Live Preview: /live`);
});
