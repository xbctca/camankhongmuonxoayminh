const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const NOVELS_FILE = path.join(DATA_DIR, 'novels.json');
const CHAPTERS_FILE = path.join(DATA_DIR, 'chapters.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const COMMENTS_FILE = path.join(DATA_DIR, 'comments.json');
const FOLLOWS_FILE = path.join(DATA_DIR, 'follows.json');
const NOTIFS_FILE = path.join(DATA_DIR, 'notifications.json');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(file, fallback) {
  ensureDir();
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  ensureDir();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'truyen';
}

function countWords(html) {
  const text = String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.split(' ').length : 0;
}

function sbHeaders(extra = {}) {
  const h = {
    apikey: SUPABASE_KEY,
    ...extra,
  };
  if (!SUPABASE_KEY.startsWith('sb_')) {
    h.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return h;
}

async function sbFetch(endpoint, opts = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    ...opts,
    headers: sbHeaders({
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    }),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error((data && (data.message || data.error)) || `Supabase error (${res.status})`);
  }
  return data;
}

async function uploadMediaBuffer(filename, buffer, contentType = 'image/png') {
  if (!USE_SUPABASE) {
    const uploadsDir = path.join(__dirname, '..', 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, filename), buffer);
    return `/uploads/${filename}`;
  }
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/yn-media/${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: sbHeaders({
      'Content-Type': contentType,
      'x-upsert': 'true',
    }),
    body: buffer,
  });
  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Không tải được ảnh lên Supabase Storage: ${errTxt}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/yn-media/${encodeURIComponent(filename)}`;
}

/* ---------------- SETTINGS ---------------- */

const DEFAULT_SETTINGS = {
  siteTitle: 'Cá Mặn Không Muốn Xoay Mình',
  siteTagline: 'Góc nhỏ đọc và lưu trữ tiểu thuyết',
  adminPassword: 'admin',
};

async function getSettings() {
  if (!USE_SUPABASE) {
    return readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  }
  const rows = await sbFetch('yn_settings?id=eq.1&select=*');
  if (!rows || !rows.length) {
    await sbFetch('yn_settings', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: 1,
        site_title: DEFAULT_SETTINGS.siteTitle,
        site_tagline: DEFAULT_SETTINGS.siteTagline,
        admin_password: DEFAULT_SETTINGS.adminPassword,
      }),
    });
    return { ...DEFAULT_SETTINGS };
  }
  const r = rows[0];
  return {
    siteTitle: r.site_title || DEFAULT_SETTINGS.siteTitle,
    siteTagline: r.site_tagline || DEFAULT_SETTINGS.siteTagline,
    adminPassword: r.admin_password ?? DEFAULT_SETTINGS.adminPassword,
  };
}

async function saveSettings(next) {
  if (!USE_SUPABASE) {
    const cur = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
    const merged = { ...cur, ...next };
    writeJson(SETTINGS_FILE, merged);
    return merged;
  }
  const cur = await getSettings();
  const merged = { ...cur, ...next };
  await sbFetch('yn_settings?id=eq.1', {
    method: 'PATCH',
    body: JSON.stringify({
      site_title: merged.siteTitle,
      site_tagline: merged.siteTagline,
      admin_password: merged.adminPassword,
    }),
  });
  return merged;
}

/* ---------------- NOVELS ---------------- */

function mapNovelRow(r) {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    author: r.author || '',
    status: r.status || 'ongoing',
    genres: Array.isArray(r.genres) ? r.genres : [],
    coverUrl: r.cover_url || '',
    description: r.description || '',
    volumes: Array.isArray(r.volumes) ? r.volumes : [],
    views: Number(r.views) || 0,
    votes: Number(r.votes) || 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function getNovels() {
  if (!USE_SUPABASE) {
    return readJson(NOVELS_FILE, []);
  }
  const rows = await sbFetch('yn_novels?select=*&order=updated_at.desc');
  return (rows || []).map(mapNovelRow);
}

async function getNovelByIdOrSlug(idOrSlug) {
  const novels = await getNovels();
  return novels.find((n) => n.id === idOrSlug || n.slug === idOrSlug) || null;
}

async function createNovel({ title, author, status, genres, coverUrl, description }) {
  const novels = await getNovels();
  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(8).toString('hex');
  let slug = slugify(title);
  if (novels.some((n) => n.slug === slug)) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }
  const now = new Date().toISOString();
  const novel = {
    id,
    slug,
    title: String(title || '').trim(),
    author: String(author || '').trim(),
    status: status || 'ongoing',
    genres: Array.isArray(genres)
      ? genres
      : String(genres || '')
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean),
    coverUrl: coverUrl || '',
    description: String(description || '').trim(),
    volumes: [],
    views: 0,
    votes: 0,
    createdAt: now,
    updatedAt: now,
  };

  if (!USE_SUPABASE) {
    novels.unshift(novel);
    writeJson(NOVELS_FILE, novels);
    return novel;
  }

  await sbFetch('yn_novels', {
    method: 'POST',
    body: JSON.stringify({
      id: novel.id,
      slug: novel.slug,
      title: novel.title,
      author: novel.author,
      status: novel.status,
      genres: novel.genres,
      cover_url: novel.coverUrl,
      description: novel.description,
      volumes: novel.volumes,
      created_at: novel.createdAt,
      updated_at: novel.updatedAt,
    }),
  });
  return novel;
}

async function updateNovel(id, patch) {
  const now = new Date().toISOString();
  if (!USE_SUPABASE) {
    const novels = readJson(NOVELS_FILE, []);
    const idx = novels.findIndex((n) => n.id === id);
    if (idx === -1) return null;
    novels[idx] = { ...novels[idx], ...patch, updatedAt: now };
    writeJson(NOVELS_FILE, novels);
    return novels[idx];
  }
  const dbPatch = { updated_at: now };
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.author !== undefined) dbPatch.author = patch.author;
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.genres !== undefined) dbPatch.genres = patch.genres;
  if (patch.coverUrl !== undefined) dbPatch.cover_url = patch.coverUrl;
  if (patch.description !== undefined) dbPatch.description = patch.description;
  if (patch.volumes !== undefined) dbPatch.volumes = patch.volumes;

  const rows = await sbFetch(`yn_novels?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(dbPatch),
  });
  return rows && rows.length ? mapNovelRow(rows[0]) : null;
}

async function deleteNovel(id) {
  if (!USE_SUPABASE) {
    const novels = readJson(NOVELS_FILE, []).filter((n) => n.id !== id);
    writeJson(NOVELS_FILE, novels);
    const chapters = readJson(CHAPTERS_FILE, []).filter((c) => c.novelId !== id);
    writeJson(CHAPTERS_FILE, chapters);
    return;
  }
  await sbFetch(`yn_chapters?novel_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  await sbFetch(`yn_novels?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/* ---------------- CHAPTERS ---------------- */

function mapChapterRow(r) {
  return {
    id: r.id,
    novelId: r.novel_id,
    volumeId: r.volume_id || '',
    title: r.title,
    content: r.content || '',
    status: r.status || 'publish',
    order: r.chapter_order ?? 0,
    wordCount: r.word_count ?? 0,
    views: Number(r.views) || 0,
    votes: Number(r.votes) || 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function getChapters(novelId) {
  if (!USE_SUPABASE) {
    const all = readJson(CHAPTERS_FILE, []);
    const list = novelId ? all.filter((c) => c.novelId === novelId) : all;
    return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));
  }
  const q = novelId
    ? `yn_chapters?novel_id=eq.${encodeURIComponent(novelId)}&select=*&order=chapter_order.asc,created_at.asc`
    : `yn_chapters?select=*&order=chapter_order.asc,created_at.asc`;
  const rows = await sbFetch(q);
  return (rows || []).map(mapChapterRow);
}

async function createChapter({ novelId, volumeId, title, content, status }) {
  const novelChapters = await getChapters(novelId);
  const maxOrder = novelChapters.reduce((m, c) => Math.max(m, c.order || 0), 0);
  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(8).toString('hex');
  const now = new Date().toISOString();
  const chapter = {
    id,
    novelId,
    volumeId: volumeId || '',
    title: String(title || '').trim(),
    content: String(content || ''),
    status: status || 'publish',
    order: maxOrder + 1,
    wordCount: countWords(content),
    views: 0,
    votes: 0,
    createdAt: now,
    updatedAt: now,
  };

  if (!USE_SUPABASE) {
    const all = readJson(CHAPTERS_FILE, []);
    all.push(chapter);
    writeJson(CHAPTERS_FILE, all);
    await updateNovel(novelId, {});
    return chapter;
  }

  await sbFetch('yn_chapters', {
    method: 'POST',
    body: JSON.stringify({
      id: chapter.id,
      novel_id: chapter.novelId,
      volume_id: chapter.volumeId,
      title: chapter.title,
      content: chapter.content,
      status: chapter.status,
      chapter_order: chapter.order,
      word_count: chapter.wordCount,
      created_at: chapter.createdAt,
      updated_at: chapter.updatedAt,
    }),
  });
  await updateNovel(novelId, {});
  return chapter;
}

async function updateChapter(id, patch) {
  const now = new Date().toISOString();
  if (!USE_SUPABASE) {
    const all = readJson(CHAPTERS_FILE, []);
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const nextContent = patch.content !== undefined ? patch.content : all[idx].content;
    all[idx] = { ...all[idx], ...patch, wordCount: countWords(nextContent), updatedAt: now };
    writeJson(CHAPTERS_FILE, all);
    await updateNovel(all[idx].novelId, {});
    return all[idx];
  }

  const dbPatch = { updated_at: now };
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.volumeId !== undefined) dbPatch.volume_id = patch.volumeId;
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.order !== undefined) dbPatch.chapter_order = patch.order;
  if (patch.content !== undefined) {
    dbPatch.content = patch.content;
    dbPatch.word_count = countWords(patch.content);
  }
  const rows = await sbFetch(`yn_chapters?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(dbPatch),
  });
  if (!rows || !rows.length) return null;
  const updated = mapChapterRow(rows[0]);
  await updateNovel(updated.novelId, {});
  return updated;
}

async function deleteChapter(id) {
  if (!USE_SUPABASE) {
    const all = readJson(CHAPTERS_FILE, []);
    const target = all.find((c) => c.id === id);
    writeJson(CHAPTERS_FILE, all.filter((c) => c.id !== id));
    if (target) await updateNovel(target.novelId, {});
    return;
  }
  const rows = await sbFetch(`yn_chapters?id=eq.${encodeURIComponent(id)}&select=novel_id`);
  await sbFetch(`yn_chapters?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (rows && rows.length) await updateNovel(rows[0].novel_id, {});
}

async function reorderChapters(items) {
  if (!USE_SUPABASE) {
    const all = readJson(CHAPTERS_FILE, []);
    const map = new Map(items.map((it) => [it.id, it]));
    for (const ch of all) {
      if (map.has(ch.id)) {
        const it = map.get(ch.id);
        ch.order = Number(it.order);
        if (it.volumeId !== undefined) ch.volumeId = String(it.volumeId);
      }
    }
    writeJson(CHAPTERS_FILE, all);
    return;
  }
  for (const it of items) {
    const patch = { chapter_order: Number(it.order) };
    if (it.volumeId !== undefined) patch.volume_id = String(it.volumeId);
    await sbFetch(`yn_chapters?id=eq.${encodeURIComponent(it.id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }
}

/* ---------------- COMMENTS ---------------- */

function mapCommentRow(r) {
  return {
    id: r.id,
    novelId: r.novel_id,
    chapterId: r.chapter_id,
    parentId: r.parent_id || '',
    userEmail: r.user_email || '',
    lineIndex: Number.isInteger(r.line_index) ? r.line_index : -1,
    linePreview: r.line_preview || '',
    authorName: r.author_name || 'Độc giả ẩn danh',
    content: r.content || '',
    createdAt: r.created_at,
  };
}

async function getComments(chapterId) {
  if (!USE_SUPABASE) {
    return readJson(COMMENTS_FILE, [])
      .filter((c) => c.chapterId === chapterId)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  try {
    const rows = await sbFetch(
      `yn_comments?chapter_id=eq.${encodeURIComponent(chapterId)}&select=*&order=created_at.asc`
    );
    return (rows || []).map(mapCommentRow);
  } catch (err) {
    if (/yn_comments/i.test(err.message || '') && /exist|not found|schema cache/i.test(err.message || '')) {
      return [];
    }
    throw err;
  }
}

async function getNovelComments(novelId) {
  if (!USE_SUPABASE) {
    return readJson(COMMENTS_FILE, [])
      .filter((c) => c.novelId === novelId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 200);
  }
  try {
    const rows = await sbFetch(
      `yn_comments?novel_id=eq.${encodeURIComponent(novelId)}&select=*&order=created_at.desc&limit=200`
    );
    return (rows || []).map(mapCommentRow);
  } catch (err) {
    if (/yn_comments/i.test(err.message || '') && /exist|not found|schema cache/i.test(err.message || '')) {
      return [];
    }
    throw err;
  }
}

async function createComment({ novelId, chapterId, parentId = '', userEmail = '', lineIndex = -1, linePreview = '', authorName = '', content = '' }) {
  const cleanContent = String(content || '').trim().slice(0, 2000);
  if (!cleanContent) throw new Error('Vui lòng nhập nội dung bình luận.');
  const cleanName = String(authorName || '').trim().slice(0, 60) || 'Độc giả ẩn danh';
  const cleanPreview = String(linePreview || '').trim().slice(0, 140);
  const idx = Number.isFinite(Number(lineIndex)) ? Math.trunc(Number(lineIndex)) : -1;

  const comment = {
    id: 'cmt_' + crypto.randomBytes(6).toString('hex'),
    novelId: String(novelId),
    chapterId: String(chapterId),
    parentId: String(parentId || ''),
    userEmail: String(userEmail || '').trim().toLowerCase(),
    lineIndex: idx,
    linePreview: cleanPreview,
    authorName: cleanName,
    content: cleanContent,
    createdAt: new Date().toISOString(),
  };

  if (!USE_SUPABASE) {
    const all = readJson(COMMENTS_FILE, []);
    all.push(comment);
    writeJson(COMMENTS_FILE, all);
    return comment;
  }

  await sbFetch('yn_comments', {
    method: 'POST',
    body: JSON.stringify({
      id: comment.id,
      novel_id: comment.novelId,
      chapter_id: comment.chapterId,
      parent_id: comment.parentId,
      user_email: comment.userEmail,
      line_index: comment.lineIndex,
      line_preview: comment.linePreview,
      author_name: comment.authorName,
      content: comment.content,
      created_at: comment.createdAt,
    }),
  });
  return comment;
}

async function getCommentById(id) {
  if (!USE_SUPABASE) {
    return readJson(COMMENTS_FILE, []).find((c) => c.id === id) || null;
  }
  const rows = await sbFetch(`yn_comments?id=eq.${encodeURIComponent(id)}&select=*`);
  return rows && rows.length ? mapCommentRow(rows[0]) : null;
}

async function deleteComment(id) {
  if (!USE_SUPABASE) {
    const all = readJson(COMMENTS_FILE, []);
    writeJson(COMMENTS_FILE, all.filter((c) => c.id !== id && c.parentId !== id));
    return;
  }
  await sbFetch(`yn_comments?parent_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  await sbFetch(`yn_comments?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

async function getCommentCountsByNovel() {
  const counts = {};
  if (!USE_SUPABASE) {
    const all = readJson(COMMENTS_FILE, []);
    for (const c of all) counts[c.novelId] = (counts[c.novelId] || 0) + 1;
    return counts;
  }
  try {
    const rows = await sbFetch('yn_comments?select=novel_id');
    for (const r of rows || []) {
      counts[r.novel_id] = (counts[r.novel_id] || 0) + 1;
    }
  } catch {}
  return counts;
}

async function incrementStat(table, file, id, field, delta = 1) {
  if (field !== 'views' && field !== 'votes') return null;
  if (!USE_SUPABASE) {
    const items = readJson(file, []);
    const idx = items.findIndex((x) => x.id === id);
    if (idx === -1) return null;
    items[idx][field] = Math.max(0, (Number(items[idx][field]) || 0) + delta);
    writeJson(file, items);
    return items[idx][field];
  }
  try {
    const rows = await sbFetch(`${table}?id=eq.${encodeURIComponent(id)}&select=${field}`);
    if (!rows || !rows.length) return null;
    const nextVal = Math.max(0, (Number(rows[0][field]) || 0) + delta);
    await sbFetch(`${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: nextVal }),
    });
    return nextVal;
  } catch {
    return null;
  }
}

const incrementNovelStat = (novelId, field, delta = 1) =>
  incrementStat('yn_novels', NOVELS_FILE, novelId, field, delta);

const incrementChapterStat = (chapterId, field, delta = 1) =>
  incrementStat('yn_chapters', CHAPTERS_FILE, chapterId, field, delta);

/* ---------------- FOLLOWS ---------------- */

async function getFollows(novelId) {
  if (!USE_SUPABASE) {
    return readJson(FOLLOWS_FILE, []).filter((f) => f.novelId === novelId);
  }
  try {
    const rows = await sbFetch(`yn_follows?novel_id=eq.${encodeURIComponent(novelId)}&select=*`);
    return (rows || []).map((r) => ({
      id: r.id,
      novelId: r.novel_id,
      email: r.user_email,
      name: r.user_name || '',
      createdAt: r.created_at,
    }));
  } catch (err) {
    if (/yn_follows/i.test(err.message || '') && /exist|not found|schema cache/i.test(err.message || '')) {
      return [];
    }
    throw err;
  }
}

async function toggleFollow(novelId, email, name = '') {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Vui lòng đăng nhập Google để theo dõi truyện.');

  if (!USE_SUPABASE) {
    const all = readJson(FOLLOWS_FILE, []);
    const idx = all.findIndex((f) => f.novelId === novelId && f.email === cleanEmail);
    let following = false;
    if (idx >= 0) {
      all.splice(idx, 1);
    } else {
      all.push({
        id: 'flw_' + crypto.randomBytes(6).toString('hex'),
        novelId,
        email: cleanEmail,
        name: String(name || ''),
        createdAt: new Date().toISOString(),
      });
      following = true;
    }
    writeJson(FOLLOWS_FILE, all);
    const count = all.filter((f) => f.novelId === novelId).length;
    return { following, followerCount: count };
  }

  const existing = await sbFetch(
    `yn_follows?novel_id=eq.${encodeURIComponent(novelId)}&user_email=eq.${encodeURIComponent(cleanEmail)}&select=id`
  );
  let following = false;
  if (existing && existing.length) {
    await sbFetch(`yn_follows?id=eq.${encodeURIComponent(existing[0].id)}`, { method: 'DELETE' });
  } else {
    await sbFetch('yn_follows', {
      method: 'POST',
      body: JSON.stringify({
        id: 'flw_' + crypto.randomBytes(6).toString('hex'),
        novel_id: novelId,
        user_email: cleanEmail,
        user_name: String(name || '').slice(0, 80),
        created_at: new Date().toISOString(),
      }),
    });
    following = true;
  }
  const list = await getFollows(novelId);
  return { following, followerCount: list.length };
}

async function getFollowedNovelsByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return [];
  let novelIds = [];
  if (!USE_SUPABASE) {
    novelIds = readJson(FOLLOWS_FILE, [])
      .filter((f) => f.email === cleanEmail)
      .map((f) => f.novelId);
  } else {
    try {
      const rows = await sbFetch(`yn_follows?user_email=eq.${encodeURIComponent(cleanEmail)}&select=novel_id`);
      novelIds = (rows || []).map((r) => r.novel_id);
    } catch {
      return [];
    }
  }
  if (!novelIds.length) return [];
  const allNovels = await getNovels();
  const idSet = new Set(novelIds);
  return allNovels.filter((n) => idSet.has(n.id));
}

/* ---------------- IN-APP NOTIFICATIONS ---------------- */

function mapNotifRow(r) {
  return {
    id: r.id,
    email: r.user_email,
    novelId: r.novel_id,
    novelTitle: r.novel_title,
    novelSlug: r.novel_slug,
    chapterId: r.chapter_id,
    chapterTitle: r.chapter_title,
    isRead: Boolean(r.is_read),
    createdAt: r.created_at,
  };
}

async function getNotifications(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return [];
  if (!USE_SUPABASE) {
    return readJson(NOTIFS_FILE, [])
      .filter((n) => n.email === cleanEmail)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 30);
  }
  try {
    const rows = await sbFetch(
      `yn_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&select=*&order=created_at.desc&limit=30`
    );
    return (rows || []).map(mapNotifRow);
  } catch (err) {
    if (/yn_notifications/i.test(err.message || '') && /exist|not found|schema cache/i.test(err.message || '')) {
      return [];
    }
    throw err;
  }
}

async function createNotificationsForFollowers(novelId, chapter) {
  const [novel, followers] = await Promise.all([
    getNovelByIdOrSlug(novelId),
    getFollows(novelId),
  ]);
  if (!novel || !followers.length) return;
  const now = new Date().toISOString();
  const items = followers.map((f) => ({
    id: 'ntf_' + crypto.randomBytes(6).toString('hex'),
    email: f.email.toLowerCase(),
    novelId: novel.id,
    novelTitle: novel.title,
    novelSlug: novel.slug,
    chapterId: chapter.id,
    chapterTitle: chapter.title,
    isRead: false,
    createdAt: now,
  }));

  if (!USE_SUPABASE) {
    const all = readJson(NOTIFS_FILE, []);
    all.unshift(...items);
    writeJson(NOTIFS_FILE, all.slice(0, 500));
    return;
  }

  try {
    await sbFetch('yn_notifications', {
      method: 'POST',
      body: JSON.stringify(
        items.map((it) => ({
          id: it.id,
          user_email: it.email,
          novel_id: it.novelId,
          novel_title: it.novelTitle,
          novel_slug: it.novelSlug,
          chapter_id: it.chapterId,
          chapter_title: it.chapterTitle,
          is_read: false,
          created_at: it.createdAt,
        }))
      ),
    });
  } catch {}
}

async function markNotificationsRead(email, id = '') {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  if (!USE_SUPABASE) {
    const all = readJson(NOTIFS_FILE, []);
    all.forEach((n) => {
      if (n.email === cleanEmail && (!id || n.id === id)) n.isRead = true;
    });
    writeJson(NOTIFS_FILE, all);
    return;
  }
  const q = id
    ? `yn_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&id=eq.${encodeURIComponent(id)}`
    : `yn_notifications?user_email=eq.${encodeURIComponent(cleanEmail)}&is_read=eq.false`;
  await sbFetch(q, {
    method: 'PATCH',
    body: JSON.stringify({ is_read: true }),
  }).catch(() => {});
}

async function createReplyNotification({ recipientEmail, replierName, replyContent, novelId, chapterId }) {
  const cleanEmail = String(recipientEmail || '').trim().toLowerCase();
  if (!cleanEmail) return;
  const [novel, chapters] = await Promise.all([
    getNovelByIdOrSlug(novelId),
    getChapters(novelId),
  ]);
  const ch = chapters.find((c) => c.id === chapterId);
  if (!novel || !ch) return;

  const snippet = String(replyContent || '').trim().slice(0, 80);
  const item = {
    id: 'ntf_' + crypto.randomBytes(6).toString('hex'),
    email: cleanEmail,
    novelId: novel.id,
    novelTitle: `${replierName} đã trả lời bình luận của bạn`,
    novelSlug: novel.slug,
    chapterId: ch.id,
    chapterTitle: `"${snippet}" · ${ch.title}`,
    isRead: false,
    createdAt: new Date().toISOString(),
  };

  if (!USE_SUPABASE) {
    const all = readJson(NOTIFS_FILE, []);
    all.unshift(item);
    writeJson(NOTIFS_FILE, all.slice(0, 500));
    return;
  }

  try {
    await sbFetch('yn_notifications', {
      method: 'POST',
      body: JSON.stringify({
        id: item.id,
        user_email: item.email,
        novel_id: item.novelId,
        novel_title: item.novelTitle,
        novel_slug: item.novelSlug,
        chapter_id: item.chapterId,
        chapter_title: item.chapterTitle,
        is_read: false,
        created_at: item.createdAt,
      }),
    });
  } catch {}
}

/* ---------------- READER PROFILES ---------------- */

async function getProfile(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  if (!USE_SUPABASE) {
    const all = readJson(PROFILES_FILE, {});
    return all[cleanEmail] || null;
  }
  try {
    const rows = await sbFetch(`yn_profiles?user_email=eq.${encodeURIComponent(cleanEmail)}&select=display_name`);
    return rows && rows.length ? rows[0].display_name : null;
  } catch {
    return null;
  }
}

async function saveProfile(email, displayName) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!cleanEmail) throw new Error('Chưa đăng nhập.');
  if (!cleanName) throw new Error('Vui lòng nhập tên hiển thị.');

  const existingOwn = await getProfile(cleanEmail);
  if (existingOwn) {
    throw new Error('Bạn đã đặt tên hiển thị rồi và không thể đổi lại.');
  }

  if (!USE_SUPABASE) {
    const all = readJson(PROFILES_FILE, {});
    const taken = Object.entries(all).some(
      ([em, nm]) => em !== cleanEmail && String(nm || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (taken) throw new Error('Tên này đã có người sử dụng, vui lòng chọn tên khác.');
    all[cleanEmail] = cleanName;
    writeJson(PROFILES_FILE, all);
    return cleanName;
  }

  const allRows = await sbFetch('yn_profiles?select=user_email,display_name').catch(() => []);
  const taken = (allRows || []).some(
    (r) =>
      String(r.user_email || '').toLowerCase() !== cleanEmail &&
      String(r.display_name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (taken) throw new Error('Tên này đã có người sử dụng, vui lòng chọn tên khác.');

  await sbFetch('yn_profiles', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      user_email: cleanEmail,
      display_name: cleanName,
      updated_at: new Date().toISOString(),
    }),
  });
  return cleanName;
}

module.exports = {
  USE_SUPABASE,
  SUPABASE_URL,
  SUPABASE_KEY,
  uploadMediaBuffer,
  getSettings,
  saveSettings,
  getNovels,
  getNovelByIdOrSlug,
  createNovel,
  updateNovel,
  deleteNovel,
  getChapters,
  createChapter,
  updateChapter,
  deleteChapter,
  reorderChapters,
  getComments,
  getNovelComments,
  getCommentById,
  createComment,
  deleteComment,
  getCommentCountsByNovel,
  incrementNovelStat,
  incrementChapterStat,
  getFollows,
  toggleFollow,
  getFollowedNovelsByEmail,
  getNotifications,
  createNotificationsForFollowers,
  createReplyNotification,
  markNotificationsRead,
  getProfile,
  saveProfile,
  countWords,
};
