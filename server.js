const http = require('http');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const store = require('./lib/store');

const PORT = process.env.PORT || 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

const activeTokens = new Set();
const loginAttempts = new Map(); // ip -> { count, lockedUntil }
const LOCK_MAX_TRIES = 3;
const LOCK_DURATION_MS = 30 * 60 * 1000;
const COOKIE_SECRET = process.env.SESSION_SECRET || store.SUPABASE_KEY || 'novel-web-dev-secret';

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function signReaderSession(user) {
  const payload = Buffer.from(JSON.stringify({ email: user.email, name: user.name, avatar: user.avatar || '', exp: Date.now() + 30 * 86400000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function getReaderSession(req) {
  const cookies = parseCookies(req);
  const raw = cookies.yn_reader;
  if (!raw || !raw.includes('.')) return null;
  const [payload, sig] = raw.split('.');
  const expected = crypto.createHmac('sha256', COOKIE_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.email || (data.exp && Date.now() > data.exp)) return null;
    return { email: data.email, name: data.name || data.email.split('@')[0], avatar: data.avatar || '' };
  } catch {
    return null;
  }
}

async function notifyFollowers(novelId, chapter) {
  try {
    await store.createNotificationsForFollowers(novelId, chapter);
  } catch {}
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

async function isAuthed(req) {
  const settings = await store.getSettings();
  if (!settings.adminPassword) return true;
  const cookies = parseCookies(req);
  return Boolean(cookies.yn_token && activeTokens.has(cookies.yn_token));
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 25 * 1024 * 1024) {
        reject(new Error('Dữ liệu quá lớn (tối đa 25MB).'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function extractZipEntry(buf, targetName) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let pos = cdOffset;
  while (pos < cdOffset + cdSize) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compMethod = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    if (name === targetName) {
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const compressed = buf.slice(dataStart, dataStart + compSize);
      if (compMethod === 0) return compressed;
      if (compMethod === 8) return zlib.inflateRawSync(compressed);
      return null;
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function docxXmlToHtml(xml) {
  const decodeXml = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const htmlParts = [];
  const pMatches = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  for (const p of pMatches) {
    const styleMatch = p.match(/<w:pStyle[^>]*w:val="([^"]+)"/i);
    const sval = styleMatch ? styleMatch[1].toLowerCase() : '';
    let tag = 'p';
    if (sval.includes('heading1') || sval.includes('heading2')) tag = 'h2';
    else if (sval.includes('heading3')) tag = 'h3';

    let inner = '';
    const runs = p.match(/<w:r[\s>][\s\S]*?<\/w:r>/g) || [];
    for (const r of runs) {
      const tMatches = r.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      let text = tMatches
        .map((t) => decodeXml(t.replace(/<w:t[^>]*>/, '').replace(/<\/w:t>/, '')))
        .join('')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      if (r.includes('<w:br')) text += '<br />';
      if (!text) continue;
      if (/<w:b(?:\s|\/|>)/.test(r) && !/<w:b\s+w:val="0"/.test(r)) text = `<strong>${text}</strong>`;
      if (/<w:i(?:\s|\/|>)/.test(r) && !/<w:i\s+w:val="0"/.test(r)) text = `<em>${text}</em>`;
      if (/<w:u(?:\s|\/|>)/.test(r) && !/<w:u\s+w:val="none"/.test(r)) text = `<u>${text}</u>`;
      inner += text;
    }
    if (inner.trim()) htmlParts.push(`<${tag}>${inner}</${tag}>`);
  }
  return htmlParts.join('\n');
}

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (ext === '.html' || ext === '.js' || ext === '.css') {
    headers['Cache-Control'] = 'no-store';
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);
    const method = req.method;

    if (method === 'GET' && pathname.startsWith('/uploads/')) {
      const target = path.join(UPLOADS_DIR, path.basename(pathname));
      if (serveStatic(res, target)) return;
      return sendJson(res, 404, { error: 'Không tìm thấy file.' });
    }
    if (method === 'GET' && (pathname === '/style.css' || pathname === '/app.js')) {
      if (serveStatic(res, path.join(PUBLIC_DIR, pathname.slice(1)))) return;
    }

    if (method === 'GET' && pathname === '/api/site') {
      const s = await store.getSettings();
      let reader = getReaderSession(req);
      if (reader) {
        const customName = await store.getProfile(reader.email);
        reader = {
          ...reader,
          name: customName || reader.name,
          hasCustomName: Boolean(customName),
        };
      }
      return sendJson(res, 200, {
        siteTitle: s.siteTitle,
        siteTagline: s.siteTagline,
        authed: await isAuthed(req),
        cloudStorage: store.USE_SUPABASE,
        reader,
        supabaseUrl: store.SUPABASE_URL,
        googleLoginEnabled: Boolean(store.USE_SUPABASE),
      });
    }

    if (method === 'PUT' && pathname === '/api/reader/profile') {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google.' });
      const body = await readBody(req);
      const displayName = await store.saveProfile(reader.email, body.displayName);
      const nextReader = { ...reader, name: displayName, hasCustomName: true };
      const signed = signReaderSession(nextReader);
      return sendJson(res, 200, { reader: nextReader }, {
        'Set-Cookie': `yn_reader=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
      });
    }

    if (method === 'POST' && pathname === '/api/reader/session') {
      const body = await readBody(req);
      const accessToken = String(body.accessToken || '').trim();
      if (!accessToken || !store.USE_SUPABASE) {
        return sendJson(res, 400, { error: 'Thiếu token đăng nhập Google.' });
      }
      const userRes = await fetch(`${store.SUPABASE_URL}/auth/v1/user`, {
        headers: {
          apikey: store.SUPABASE_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!userRes.ok) return sendJson(res, 401, { error: 'Phiên đăng nhập Google không hợp lệ.' });
      const userData = await userRes.json();
      if (!userData.email) return sendJson(res, 400, { error: 'Tài khoản Google chưa có email.' });
      const meta = userData.user_metadata || {};
      const reader = {
        email: userData.email,
        name: meta.full_name || meta.name || userData.email.split('@')[0],
        avatar: meta.avatar_url || meta.picture || '',
      };
      const signed = signReaderSession(reader);
      return sendJson(res, 200, { reader }, {
        'Set-Cookie': `yn_reader=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
      });
    }

    if (method === 'POST' && pathname === '/api/reader/logout') {
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': 'yn_reader=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      });
    }

    if (method === 'GET' && pathname === '/api/reader/notifications') {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 200, { items: [], unreadCount: 0 });
      const items = await store.getNotifications(reader.email);
      const unreadCount = items.filter((it) => !it.isRead).length;
      return sendJson(res, 200, { items, unreadCount });
    }

    if (method === 'POST' && pathname === '/api/reader/notifications/read') {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google.' });
      const body = await readBody(req);
      await store.markNotificationsRead(reader.email, body.id || '');
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/reader/follows') {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 200, []);
      return sendJson(res, 200, await store.getFollowedNovelsByEmail(reader.email));
    }

    if (method === 'GET' && pathname === '/api/novels') {
      const [novels, cmtCounts] = await Promise.all([
        store.getNovels(),
        store.getCommentCountsByNovel(),
      ]);
      const result = await Promise.all(
        novels.map(async (n) => {
          const chs = (await store.getChapters(n.id)).filter((c) => c.status === 'publish');
          const latest = chs.length ? chs[chs.length - 1] : null;
          const totalViews = (n.views || 0) + chs.reduce((s, c) => s + (c.views || 0), 0);
          const totalVotes = (n.votes || 0) + chs.reduce((s, c) => s + (c.votes || 0), 0);
          return {
            ...n,
            views: totalViews,
            votes: totalVotes,
            commentCount: cmtCounts[n.id] || 0,
            chapterCount: chs.length,
            latestChapter: latest ? { id: latest.id, title: latest.title, createdAt: latest.createdAt } : null,
          };
        })
      );
      return sendJson(res, 200, result);
    }

    let m;
    if (method === 'GET' && (m = pathname.match(/^\/api\/novels\/([^/]+)$/))) {
      const novel = await store.getNovelByIdOrSlug(m[1]);
      if (!novel) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
      const includeDrafts = urlObj.searchParams.get('all') === '1' && (await isAuthed(req));
      const [chaptersRaw, cmtCounts, follows] = await Promise.all([
        store.getChapters(novel.id),
        store.getCommentCountsByNovel(),
        store.getFollows(novel.id),
      ]);
      const reader = getReaderSession(req);
      const following = Boolean(reader && follows.some((f) => f.email === reader.email.toLowerCase()));
      const pubChapters = chaptersRaw.filter((c) => c.status === 'publish');
      const totalViews = (novel.views || 0) + pubChapters.reduce((s, c) => s + (c.views || 0), 0);
      const totalVotes = (novel.votes || 0) + pubChapters.reduce((s, c) => s + (c.votes || 0), 0);
      const chapters = chaptersRaw
        .filter((c) => includeDrafts || c.status === 'publish')
        .map(({ content, ...meta }) => meta);
      return sendJson(res, 200, {
        novel: {
          ...novel,
          views: totalViews,
          votes: totalVotes,
          commentCount: cmtCounts[novel.id] || 0,
          followerCount: follows.length,
          following,
        },
        chapters,
      });
    }

    if (method === 'POST' && (m = pathname.match(/^\/api\/novels\/([^/]+)\/follow$/))) {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google để theo dõi truyện.' });
      const novel = await store.getNovelByIdOrSlug(m[1]);
      if (!novel) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
      const resFollow = await store.toggleFollow(novel.id, reader.email, reader.name);
      return sendJson(res, 200, resFollow);
    }

    if (method === 'POST' && (m = pathname.match(/^\/api\/novels\/([^/]+)\/vote$/))) {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google để vote truyện.' });
      const novel = await store.getNovelByIdOrSlug(m[1]);
      if (!novel) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
      const body = await readBody(req);
      const delta = body.delta === -1 ? -1 : 1;
      await store.incrementNovelStat(novel.id, 'votes', delta);
      const updatedNovel = await store.getNovelByIdOrSlug(novel.id);
      const pubChapters = (await store.getChapters(novel.id)).filter((c) => c.status === 'publish');
      const totalVotes = (updatedNovel.votes || 0) + pubChapters.reduce((s, c) => s + (c.votes || 0), 0);
      return sendJson(res, 200, { votes: totalVotes });
    }

    if (method === 'POST' && (m = pathname.match(/^\/api\/chapters\/([^/]+)\/vote$/))) {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google để vote chương.' });
      const body = await readBody(req);
      const delta = body.delta === -1 ? -1 : 1;
      const votes = await store.incrementChapterStat(m[1], 'votes', delta);
      return sendJson(res, 200, { votes: votes !== null ? votes : 0 });
    }

    if (method === 'GET' && (m = pathname.match(/^\/api\/novels\/([^/]+)\/chapters\/([^/]+)$/))) {
      const novel = await store.getNovelByIdOrSlug(m[1]);
      if (!novel) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
      const authed = await isAuthed(req);
      const chapters = (await store.getChapters(novel.id)).filter((c) => authed || c.status === 'publish');
      const idx = chapters.findIndex((c) => c.id === m[2]);
      if (idx === -1) return sendJson(res, 404, { error: 'Không tìm thấy chương.' });
      const ch = chapters[idx];
      const nextViews = await store.incrementChapterStat(ch.id, 'views', 1);
      return sendJson(res, 200, {
        novel: {
          id: novel.id,
          slug: novel.slug,
          title: novel.title,
          author: novel.author,
          volumes: novel.volumes || [],
        },
        chapter: {
          ...ch,
          views: nextViews !== null ? nextViews : (ch.views || 0),
          votes: ch.votes || 0,
        },
        prev: idx > 0 ? { id: chapters[idx - 1].id, title: chapters[idx - 1].title } : null,
        next: idx < chapters.length - 1 ? { id: chapters[idx + 1].id, title: chapters[idx + 1].title } : null,
        toc: chapters.map(({ id, title, volumeId, wordCount, order }) => ({ id, title, volumeId, wordCount, order })),
      });
    }

    if (method === 'GET' && (m = pathname.match(/^\/api\/novels\/([^/]+)\/comments$/))) {
      const reader = getReaderSession(req);
      const list = await store.getNovelComments(m[1]);
      const safe = list.map(({ userEmail, ...rest }) => ({
        ...rest,
        isMine: Boolean(reader && userEmail && userEmail.toLowerCase() === reader.email.toLowerCase()),
      }));
      return sendJson(res, 200, safe);
    }

    if (method === 'GET' && (m = pathname.match(/^\/api\/chapters\/([^/]+)\/comments$/))) {
      const reader = getReaderSession(req);
      const list = await store.getComments(m[1]);
      const safe = list.map(({ userEmail, ...rest }) => ({
        ...rest,
        isMine: Boolean(reader && userEmail && userEmail.toLowerCase() === reader.email.toLowerCase()),
      }));
      return sendJson(res, 200, safe);
    }

    if (method === 'POST' && (m = pathname.match(/^\/api\/chapters\/([^/]+)\/comments$/))) {
      const reader = getReaderSession(req);
      if (!reader) return sendJson(res, 401, { error: 'Vui lòng đăng nhập Google để bình luận.' });
      const body = await readBody(req);
      if (!body.novelId) return sendJson(res, 400, { error: 'Thiếu thông tin truyện.' });
      let displayName = await store.getProfile(reader.email);
      if (!displayName && body.authorName && String(body.authorName).trim()) {
        displayName = await store.saveProfile(reader.email, body.authorName).catch(() => null);
      }
      const finalName = displayName || reader.name || 'Độc giả';
      const parentId = String(body.parentId || '').trim();
      const created = await store.createComment({
        novelId: body.novelId,
        chapterId: m[1],
        parentId,
        userEmail: reader.email,
        lineIndex: body.lineIndex,
        linePreview: body.linePreview,
        authorName: finalName,
        content: body.content,
      });

      if (parentId) {
        const parent = await store.getCommentById(parentId).catch(() => null);
        if (parent && parent.userEmail && parent.userEmail.toLowerCase() !== reader.email.toLowerCase()) {
          store.createReplyNotification({
            recipientEmail: parent.userEmail,
            replierName: finalName,
            replyContent: created.content,
            novelId: body.novelId,
            chapterId: m[1],
          }).catch(() => {});
        }
      }

      const { userEmail, ...safeCreated } = created;
      return sendJson(res, 200, { ...safeCreated, isMine: true });
    }

    if (method === 'DELETE' && (m = pathname.match(/^\/api\/reader\/comments\/([^/]+)$/))) {
      const reader = getReaderSession(req);
      const admin = await isAuthed(req);
      if (!reader && !admin) return sendJson(res, 401, { error: 'Vui lòng đăng nhập.' });
      const cmt = await store.getCommentById(m[1]);
      if (!cmt) return sendJson(res, 404, { error: 'Không tìm thấy bình luận.' });
      if (!admin && (!cmt.userEmail || cmt.userEmail.toLowerCase() !== reader.email.toLowerCase())) {
        return sendJson(res, 403, { error: 'Bạn chỉ có thể xóa bình luận của chính mình.' });
      }
      await store.deleteComment(m[1]);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const ip = getClientIp(req);
      const now = Date.now();
      const rec = loginAttempts.get(ip) || { count: 0, lockedUntil: 0 };
      if (rec.lockedUntil > now) {
        const mins = Math.ceil((rec.lockedUntil - now) / 60000);
        return sendJson(res, 429, { error: `Bạn đã nhập sai quá 3 lần. Vui lòng thử lại sau ${mins} phút.` });
      }
      if (rec.lockedUntil && rec.lockedUntil <= now) {
        rec.count = 0;
        rec.lockedUntil = 0;
      }

      const body = await readBody(req);
      const s = await store.getSettings();
      if (!s.adminPassword || String(body.password || '') === s.adminPassword) {
        loginAttempts.delete(ip);
        const token = crypto.randomBytes(24).toString('hex');
        activeTokens.add(token);
        return sendJson(res, 200, { ok: true }, {
          'Set-Cookie': `yn_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
        });
      }

      rec.count += 1;
      if (rec.count >= LOCK_MAX_TRIES) {
        rec.lockedUntil = now + LOCK_DURATION_MS;
        loginAttempts.set(ip, rec);
        return sendJson(res, 429, { error: 'Bạn đã nhập sai mật khẩu 3 lần. Tài khoản tạm khóa 30 phút.' });
      }
      loginAttempts.set(ip, rec);
      const left = LOCK_MAX_TRIES - rec.count;
      return sendJson(res, 401, { error: `Mật khẩu chưa đúng (còn ${left} lần thử).` });
    }

    if (pathname.startsWith('/api/admin')) {
      if (!(await isAuthed(req))) return sendJson(res, 401, { error: 'Vui lòng đăng nhập quản trị.' });

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await readBody(req);
        const updated = await store.saveSettings({
          siteTitle: body.siteTitle,
          siteTagline: body.siteTagline,
          ...(body.adminPassword !== undefined ? { adminPassword: body.adminPassword } : {}),
        });
        return sendJson(res, 200, { siteTitle: updated.siteTitle, siteTagline: updated.siteTagline });
      }

      if (method === 'POST' && pathname === '/api/admin/upload') {
        const body = await readBody(req);
        if (!body.dataBase64) return sendJson(res, 400, { error: 'Chưa chọn ảnh.' });
        const mimeMatch = body.dataBase64.match(/^data:([^;]+);base64,/);
        const contentType = mimeMatch ? mimeMatch[1] : 'image/png';
        const ext = path.extname(body.filename || '').toLowerCase() || '.png';
        const fname = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        const buf = Buffer.from(body.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
        const url = await store.uploadMediaBuffer(fname, buf, contentType);
        return sendJson(res, 200, { url });
      }

      if (method === 'POST' && pathname === '/api/admin/import-docx') {
        const body = await readBody(req);
        if (!body.dataBase64) return sendJson(res, 400, { error: 'Chưa chọn file .docx.' });
        const buf = Buffer.from(body.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
        const xmlBuf = extractZipEntry(buf, 'word/document.xml');
        if (!xmlBuf) return sendJson(res, 400, { error: 'File .docx không hợp lệ.' });
        const html = docxXmlToHtml(xmlBuf.toString('utf8'));
        const suggestedTitle = path.basename(body.filename || '', path.extname(body.filename || ''));
        return sendJson(res, 200, { html, suggestedTitle });
      }

      if (method === 'POST' && pathname === '/api/admin/novels') {
        const body = await readBody(req);
        if (!String(body.title || '').trim()) return sendJson(res, 400, { error: 'Vui lòng nhập tên truyện.' });
        return sendJson(res, 200, await store.createNovel(body));
      }

      if (method === 'PUT' && (m = pathname.match(/^\/api\/admin\/novels\/([^/]+)$/))) {
        const body = await readBody(req);
        const patch = {};
        if (body.title !== undefined) {
          if (!String(body.title).trim()) return sendJson(res, 400, { error: 'Vui lòng nhập tên truyện.' });
          patch.title = String(body.title).trim();
        }
        if (body.author !== undefined) patch.author = String(body.author).trim();
        if (body.status !== undefined) patch.status = String(body.status);
        if (body.coverUrl !== undefined) patch.coverUrl = String(body.coverUrl).trim();
        if (body.description !== undefined) patch.description = String(body.description).trim();
        if (body.genres !== undefined) {
          patch.genres = Array.isArray(body.genres)
            ? body.genres
            : String(body.genres || '')
                .split(',')
                .map((g) => g.trim())
                .filter(Boolean);
        }
        const updated = await store.updateNovel(m[1], patch);
        if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
        return sendJson(res, 200, updated);
      }

      if (method === 'DELETE' && (m = pathname.match(/^\/api\/admin\/novels\/([^/]+)$/))) {
        await store.deleteNovel(m[1]);
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && (m = pathname.match(/^\/api\/admin\/novels\/([^/]+)\/volumes$/))) {
        const novel = await store.getNovelByIdOrSlug(m[1]);
        if (!novel) return sendJson(res, 404, { error: 'Không tìm thấy truyện.' });
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        if (!name) return sendJson(res, 400, { error: 'Vui lòng nhập tên tập.' });
        const vol = { id: 'vol_' + Math.random().toString(36).slice(2, 9), name };
        const volumes = [...(novel.volumes || []), vol];
        await store.updateNovel(novel.id, { volumes });
        return sendJson(res, 200, { volume: vol, volumes });
      }

      if (method === 'POST' && pathname === '/api/admin/chapters') {
        const body = await readBody(req);
        if (!body.novelId || !String(body.title || '').trim()) {
          return sendJson(res, 400, { error: 'Vui lòng nhập tên chương.' });
        }
        if (!String(body.content || '').trim()) {
          return sendJson(res, 400, { error: 'Vui lòng nhập nội dung chương.' });
        }
        const created = await store.createChapter(body);
        if (created.status === 'publish') {
          notifyFollowers(body.novelId, created);
        }
        return sendJson(res, 200, created);
      }

      if (method === 'PUT' && (m = pathname.match(/^\/api\/admin\/chapters\/([^/]+)$/))) {
        const body = await readBody(req);
        const ch = await store.updateChapter(m[1], body);
        if (!ch) return sendJson(res, 404, { error: 'Không tìm thấy chương.' });
        return sendJson(res, 200, ch);
      }

      if (method === 'DELETE' && (m = pathname.match(/^\/api\/admin\/chapters\/([^/]+)$/))) {
        await store.deleteChapter(m[1]);
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/admin/chapters/reorder') {
        const body = await readBody(req);
        if (!Array.isArray(body.items)) return sendJson(res, 400, { error: 'Dữ liệu không hợp lệ.' });
        await store.reorderChapters(body.items);
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'DELETE' && (m = pathname.match(/^\/api\/admin\/comments\/([^/]+)$/))) {
        await store.deleteComment(m[1]);
        return sendJson(res, 200, { ok: true });
      }
    }

    serveStatic(res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Lỗi máy chủ.' });
  }
});

server.listen(PORT, () => {
  console.log(`Novel Web (${store.USE_SUPABASE ? 'Supabase Cloud' : 'Local JSON'}) running at http://localhost:${PORT}`);
});
