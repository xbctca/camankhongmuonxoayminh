(function () {
  'use strict';

  const app = document.getElementById('app');
  const tocModal = document.getElementById('toc-modal');
  const tocModalTitle = document.getElementById('toc-modal-title');
  const tocModalBody = document.getElementById('toc-modal-body');

  let siteInfo = {
    siteTitle: 'Cá Mặn Không Muốn Xoay Mình',
    siteTagline: 'Góc nhỏ đọc và lưu trữ tiểu thuyết',
    authed: false,
    reader: null,
    supabaseUrl: '',
    googleLoginEnabled: false,
  };

  function startGoogleLogin() {
    if (!siteInfo.supabaseUrl) {
      alert('Chức năng đăng nhập Google chưa được cấu hình.');
      return;
    }
    const redirectTo = window.location.origin + window.location.pathname;
    window.location.href = `${siteInfo.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
  }

  async function handleOAuthCallback() {
    const hash = window.location.hash || '';
    if (!hash.includes('access_token=')) return;
    const params = new URLSearchParams(hash.slice(1));
    const accessToken = params.get('access_token');
    if (!accessToken) return;
    try {
      await api('/api/reader/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken }),
      });
    } catch {}
    history.replaceState({}, '', window.location.pathname + window.location.search);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const ICON_EYE = '<svg class="stat-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICON_CMT = '<svg class="stat-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  function heartSvg(filled) {
    return `<svg class="stat-svg" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
  }
  function bellSvg(filled) {
    return `<svg class="stat-svg" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
  }

  function statusText(st) {
    if (st === 'completed') return 'Hoàn thành';
    if (st === 'hiatus') return 'Tạm ngưng';
    return 'Đang tiến hành';
  }

  async function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function api(url, opts) {
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra');
    return data;
  }

  async function navigate(path) {
    if (window.location.pathname !== path) {
      history.pushState({}, '', path);
    }
    await render({ scrollTop: true });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('#') || a.target === '_blank') return;
    if (href.startsWith('/')) {
      e.preventDefault();
      navigate(href);
    }
  });

  window.addEventListener('popstate', render);

  // TOC Modal controls
  function openTocModal(novel, toc, currentId) {
    tocModalTitle.textContent = `Mục lục — ${novel.title}`;
    const vols = novel.volumes || [];
    const grouped = new Map([['', []]]);
    vols.forEach((v) => grouped.set(v.id, []));
    toc.forEach((ch) => {
      const k = grouped.has(ch.volumeId || '') ? (ch.volumeId || '') : '';
      grouped.get(k).push(ch);
    });

    let html = `<div style="margin-bottom:12px;"><a href="/truyen/${esc(novel.slug)}" class="btn btn-sm">← Trang thông tin truyện</a></div>`;
    vols.forEach((v) => {
      const list = grouped.get(v.id) || [];
      if (!list.length) return;
      html += `<div class="toc-vol-title">${esc(v.name)}</div>`;
      list.forEach((ch) => {
        html += `<a href="/truyen/${esc(novel.slug)}/${esc(ch.id)}" class="toc-modal-item ${ch.id === currentId ? 'is-current' : ''}">${esc(ch.title)}</a>`;
      });
    });
    const standalone = grouped.get('') || [];
    if (standalone.length) {
      if (vols.length) html += `<div class="toc-vol-title">Chương lẻ</div>`;
      standalone.forEach((ch) => {
        html += `<a href="/truyen/${esc(novel.slug)}/${esc(ch.id)}" class="toc-modal-item ${ch.id === currentId ? 'is-current' : ''}">${esc(ch.title)}</a>`;
      });
    }
    tocModalBody.innerHTML = html;
    tocModal.classList.add('is-open');
  }

  function closeTocModal() {
    tocModal.classList.remove('is-open');
  }
  document.getElementById('toc-close').addEventListener('click', closeTocModal);
  document.getElementById('toc-backdrop').addEventListener('click', closeTocModal);
  tocModalBody.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeTocModal();
  });

  async function loadSiteInfo() {
    try {
      siteInfo = await api('/api/site');
      document.getElementById('site-title').textContent = siteInfo.siteTitle;
      document.getElementById('site-tagline').textContent = siteInfo.siteTagline;
      document.getElementById('footer-text').textContent = `${siteInfo.siteTitle} · Đọc truyện vui vẻ~`;
      const adminNav = document.getElementById('nav-admin-link');
      if (adminNav) adminNav.style.display = siteInfo.authed ? '' : 'none';
      const avatarWrap = document.getElementById('topbar-avatar-wrap');
      if (avatarWrap) {
        if (siteInfo.reader && siteInfo.reader.avatar) {
          avatarWrap.innerHTML = `<img src="${esc(siteInfo.reader.avatar)}" alt="${esc(siteInfo.reader.name)}" class="topbar-avatar-img" referrerpolicy="no-referrer" />`;
        } else if (siteInfo.reader) {
          const initial = (siteInfo.reader.name || siteInfo.reader.email || 'U').trim().charAt(0).toUpperCase();
          avatarWrap.innerHTML = `<span class="topbar-avatar-letter">${esc(initial)}</span>`;
        } else {
          avatarWrap.innerHTML = `<svg class="topbar-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>`;
        }
      }
      refreshNotifBadge();
    } catch {}
  }

  /* ---------------- SMART TOPBAR (Auto-hide on scroll down, show on scroll up) ---------------- */
  const smartTopbar = document.getElementById('smart-topbar');
  let lastScrollY = window.scrollY || 0;
  window.addEventListener('scroll', () => {
    const curY = window.scrollY || 0;
    if (curY <= 60) {
      smartTopbar.classList.remove('is-hidden');
    } else if (curY > lastScrollY + 6) {
      smartTopbar.classList.add('is-hidden');
    } else if (curY < lastScrollY - 6) {
      smartTopbar.classList.remove('is-hidden');
    }
    lastScrollY = curY;
  }, { passive: true });

  const topbarModal = document.getElementById('topbar-modal');
  const topbarModalTitle = document.getElementById('topbar-modal-title');
  const topbarModalBody = document.getElementById('topbar-modal-body');
  const closeTopbarModal = () => topbarModal.classList.remove('is-open');
  document.getElementById('topbar-close').onclick = closeTopbarModal;
  document.getElementById('topbar-backdrop').onclick = closeTopbarModal;
  topbarModalBody.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeTopbarModal();
  });

  async function refreshNotifBadge() {
    const badge = document.getElementById('topbar-notif-badge');
    if (!badge) return;
    if (!siteInfo.reader) {
      badge.style.display = 'none';
      return;
    }
    try {
      const data = await api('/api/reader/notifications');
      if (data.unreadCount > 0) {
        badge.textContent = data.unreadCount > 99 ? '99+' : String(data.unreadCount);
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    } catch {
      badge.style.display = 'none';
    }
  }

  document.getElementById('topbar-search-btn').addEventListener('click', async () => {
    topbarModalTitle.textContent = '🔍 Tìm kiếm truyện';
    topbarModalBody.innerHTML = `
      <input type="search" id="quick-search-input" class="input" placeholder="Nhập tên truyện hoặc tác giả..." autofocus style="margin-bottom:14px;" />
      <div id="quick-search-results" style="display:flex;flex-direction:column;gap:8px;">Đang tải...</div>
    `;
    topbarModal.classList.add('is-open');
    const resultsEl = document.getElementById('quick-search-results');
    const inputEl = document.getElementById('quick-search-input');
    try {
      const novels = await api('/api/novels');
      const drawSearch = (q) => {
        const list = novels.filter(
          (n) => !q || n.title.toLowerCase().includes(q) || (n.author || '').toLowerCase().includes(q)
        );
        if (!list.length) {
          resultsEl.innerHTML = `<p style="color:#777;font-size:13.5px;">Không tìm thấy truyện phù hợp.</p>`;
          return;
        }
        resultsEl.innerHTML = list
          .map(
            (n) => `
          <a href="/truyen/${esc(n.slug)}" class="toc-modal-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <span><strong>${esc(n.title)}</strong>${n.author ? ` <small style="color:#777;">· ${esc(n.author)}</small>` : ''}</span>
            <span class="badge badge-accent">${n.chapterCount} ch</span>
          </a>`
          )
          .join('');
      };
      drawSearch('');
      inputEl.addEventListener('input', () => drawSearch(inputEl.value.trim().toLowerCase()));
      setTimeout(() => inputEl.focus(), 50);
    } catch {
      resultsEl.innerHTML = `<p style="color:#b91c1c;">Không tải được danh sách truyện.</p>`;
    }
  });

  document.getElementById('topbar-notif-btn').addEventListener('click', async () => {
    topbarModalTitle.textContent = '🔔 Thông báo';
    if (!siteInfo.reader) {
      topbarModalBody.innerHTML = `
        <div style="text-align:center;padding:18px 8px;">
          <p style="font-size:14px;color:#555;margin:0 0 14px;">Đăng nhập tài khoản Google để theo dõi truyện và nhận thông báo khi có chương mới.</p>
          <button type="button" id="notif-google-btn" class="btn btn-primary">Đăng nhập Google</button>
        </div>
      `;
      topbarModal.classList.add('is-open');
      document.getElementById('notif-google-btn').onclick = startGoogleLogin;
      return;
    }
    topbarModalBody.innerHTML = `<p style="color:#777;">Đang tải thông báo...</p>`;
    topbarModal.classList.add('is-open');
    try {
      const data = await api('/api/reader/notifications');
      const items = data.items || [];
      if (!items.length) {
        topbarModalBody.innerHTML = `<p style="color:#777;font-size:14px;">Chưa có thông báo nào. Hãy bấm <strong>🔔 Theo dõi truyện</strong> ở bộ truyện bạn thích để nhận thông báo khi ra chương mới!</p>`;
        return;
      }
      topbarModalBody.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
          <button type="button" id="mark-all-read-btn" class="btn btn-sm">Đánh dấu đã đọc tất cả</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${items
            .map(
              (it) => `
            <a href="/truyen/${esc(it.novelSlug)}/${esc(it.chapterId)}" class="toc-modal-item js-notif-link" data-id="${esc(it.id)}" style="${it.isRead ? 'opacity:0.7;' : 'background:#fdf2f6;border-left:3px solid var(--accent);'}">
              <div style="font-weight:700;font-size:14px;">${esc(it.novelTitle)}</div>
              <div style="font-size:13px;color:var(--accent);">Chương mới: ${esc(it.chapterTitle)}</div>
            </a>`
            )
            .join('')}
        </div>
      `;
      document.getElementById('mark-all-read-btn').onclick = async () => {
        await api('/api/reader/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        refreshNotifBadge();
        document.getElementById('topbar-notif-btn').click();
      };
      topbarModalBody.querySelectorAll('.js-notif-link').forEach((a) => {
        a.addEventListener('click', () => {
          api('/api/reader/notifications/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: a.dataset.id }),
          }).then(refreshNotifBadge).catch(() => {});
        });
      });
    } catch {
      topbarModalBody.innerHTML = `<p style="color:#b91c1c;">Không tải được thông báo.</p>`;
    }
  });

  document.getElementById('topbar-account-btn').addEventListener('click', async () => {
    topbarModalTitle.textContent = '👤 Tài khoản của tôi';
    if (!siteInfo.reader) {
      topbarModalBody.innerHTML = `
        <div style="text-align:center;padding:18px 8px;">
          <p style="font-size:14px;color:#555;margin:0 0 14px;">Đăng nhập bằng Google để vote, bình luận theo dòng và nhận thông báo khi truyện bạn theo dõi ra chương mới.</p>
          <button type="button" id="acc-google-btn" class="btn btn-primary">Đăng nhập Google</button>
        </div>
      `;
      topbarModal.classList.add('is-open');
      document.getElementById('acc-google-btn').onclick = startGoogleLogin;
      return;
    }
    topbarModalBody.innerHTML = `<p style="color:#777;">Đang tải...</p>`;
    topbarModal.classList.add('is-open');
    let followed = [];
    try {
      followed = await api('/api/reader/follows');
    } catch {}
    topbarModalBody.innerHTML = `
      <div style="padding:12px;border-radius:10px;background:#fdf6f8;margin-bottom:16px;">
        <div style="font-weight:700;font-size:15px;" id="acc-display-name">${esc(siteInfo.reader.name)}</div>
        <div style="font-size:13px;color:#666;margin-bottom:10px;">${esc(siteInfo.reader.email)}</div>
        ${
          siteInfo.reader.hasCustomName
            ? `<div style="font-size:12.5px;color:#777;">Tên hiển thị cố định (chỉ đặt 1 lần, không thể đổi).</div>`
            : `<label style="display:block;font-size:12.5px;font-weight:600;margin-bottom:4px;color:#444;">Đặt tên hiển thị trên web (chỉ đặt 1 lần, không trùng người khác)</label>
               <div style="display:flex;gap:8px;">
                 <input type="text" id="acc-nick-input" class="input" value="" placeholder="Nhập bút danh của bạn..." style="flex:1;" />
                 <button type="button" id="acc-nick-save" class="btn btn-primary btn-sm">Lưu tên</button>
               </div>
               <div id="acc-nick-msg" style="font-size:12.5px;margin-top:6px;"></div>`
        }
      </div>
      <div style="font-weight:700;font-size:14px;margin-bottom:8px;">◈ Truyện đang theo dõi (${followed.length})</div>
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:18px;">
        ${
          followed.length
            ? followed.map((n) => `<a href="/truyen/${esc(n.slug)}" class="toc-modal-item">${esc(n.title)}</a>`).join('')
            : `<p style="font-size:13.5px;color:#777;">Bạn chưa theo dõi truyện nào.</p>`
        }
      </div>
      <button type="button" id="acc-logout-btn" class="btn btn-danger" style="width:100%;">Đăng xuất tài khoản</button>
    `;
    const saveNickBtn = document.getElementById('acc-nick-save');
    if (saveNickBtn) {
      saveNickBtn.onclick = async () => {
        const val = document.getElementById('acc-nick-input').value.trim();
        const msgEl = document.getElementById('acc-nick-msg');
        if (!val) {
          msgEl.style.color = '#b91c1c';
          msgEl.textContent = 'Vui lòng nhập tên hiển thị.';
          return;
        }
        try {
          const res = await api('/api/reader/profile', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: val }),
          });
          siteInfo.reader = res.reader;
          document.getElementById('topbar-account-btn').click();
        } catch (err) {
          msgEl.style.color = '#b91c1c';
          msgEl.textContent = err.message;
        }
      };
    }
    document.getElementById('acc-logout-btn').onclick = async () => {
      await api('/api/reader/logout', { method: 'POST' });
      closeTopbarModal();
      render();
    };
  });

  /* ---------------- 1. HOME PAGE ---------------- */
  async function renderHome() {
    document.title = siteInfo.siteTitle;
    const novels = await api('/api/novels');

    const genreMap = new Map();
    novels.forEach((n) => {
      (n.genres || []).forEach((g) => {
        const clean = String(g || '').trim();
        if (clean && !genreMap.has(clean.toLowerCase())) {
          genreMap.set(clean.toLowerCase(), clean);
        }
      });
    });
    const genres = Array.from(genreMap.values());
    let activeGenre = 'all';

    app.innerHTML = `
      <div class="home-toolbar">
        <h1 class="home-heading" id="home-heading">Tất cả truyện (${novels.length})</h1>
        <input type="search" id="home-search" class="search-input" placeholder="Tìm tên truyện hoặc tác giả..." />
      </div>
      ${genres.length ? `
        <div class="genre-filter-bar" id="genre-filter-bar">
          <button type="button" class="genre-pill is-active" data-genre="all">Tất cả</button>
          ${genres.map((g) => `<button type="button" class="genre-pill" data-genre="${esc(g.toLowerCase())}">${esc(g)}</button>`).join('')}
        </div>
      ` : ''}
      <div class="novel-grid" id="novel-grid"></div>
    `;

    const grid = document.getElementById('novel-grid');
    const heading = document.getElementById('home-heading');
    function draw(list) {
      heading.textContent = activeGenre === 'all'
        ? `Tất cả truyện (${list.length})`
        : `${genreMap.get(activeGenre) || activeGenre} (${list.length})`;
      if (!list.length) {
        grid.innerHTML = siteInfo.authed
          ? `<p style="color:#666;">Không có truyện nào phù hợp. Hãy vào <a href="/admin" style="color:var(--accent);font-weight:600;">Quản lý truyện</a> để thêm truyện!</p>`
          : `<p style="color:#666;">Hiện chưa có truyện nào trong mục này.</p>`;
        return;
      }
      grid.innerHTML = list
        .map(
          (n) => `
        <a href="/truyen/${esc(n.slug)}" class="novel-card">
          <div class="novel-cover">
            ${n.coverUrl ? `<img src="${esc(n.coverUrl)}" alt="${esc(n.title)}" />` : '◈'}
          </div>
          <div class="novel-card-body">
            <h2 class="novel-card-title">${esc(n.title)}</h2>
            ${n.author ? `<div class="novel-card-author">${esc(n.author)}</div>` : ''}
            <div class="novel-card-meta">
              <span class="badge badge-accent">${n.chapterCount} chương</span>
              <span class="badge">${statusText(n.status)}</span>
              ${(n.genres || []).map((g) => `<span class="badge">${esc(g)}</span>`).join('')}
              <span class="badge stat-inline">${ICON_EYE} ${(n.views || 0).toLocaleString('vi-VN')}</span>
              <span class="badge stat-inline">${heartSvg(Boolean(localStorage.getItem('yn_voted_' + n.id)))} ${(n.votes || 0).toLocaleString('vi-VN')}</span>
              <span class="badge stat-inline">${ICON_CMT} ${(n.commentCount || 0).toLocaleString('vi-VN')}</span>
            </div>
            ${n.latestChapter ? `<div style="font-size:12px;color:#888;margin-bottom:4px;">Mới nhất: ${esc(n.latestChapter.title)}</div>` : ''}
            <div class="novel-card-desc">${esc(n.description)}</div>
          </div>
        </a>`
        )
        .join('');
    }

    function applyFilter() {
      const q = document.getElementById('home-search').value.trim().toLowerCase();
      draw(
        novels.filter((n) => {
          const matchText =
            !q ||
            n.title.toLowerCase().includes(q) ||
            (n.author || '').toLowerCase().includes(q);
          const matchGenre =
            activeGenre === 'all' ||
            (n.genres || []).some((g) => String(g).trim().toLowerCase() === activeGenre);
          return matchText && matchGenre;
        })
      );
    }

    applyFilter();
    document.getElementById('home-search').addEventListener('input', applyFilter);
    const filterBar = document.getElementById('genre-filter-bar');
    if (filterBar) {
      filterBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.genre-pill');
        if (!btn) return;
        activeGenre = btn.dataset.genre;
        filterBar.querySelectorAll('.genre-pill').forEach((p) => p.classList.toggle('is-active', p === btn));
        applyFilter();
      });
    }
  }

  /* ---------------- 2. NOVEL DETAIL & AUTO-TOC ---------------- */
  async function renderNovel(slug) {
    const { novel, chapters } = await api(`/api/novels/${encodeURIComponent(slug)}`);
    document.title = `${novel.title} — ${siteInfo.siteTitle}`;
    const first = chapters[0];
    const latest = chapters[chapters.length - 1];

    const vols = novel.volumes || [];
    const grouped = new Map([['', []]]);
    vols.forEach((v) => grouped.set(v.id, []));
    chapters.forEach((ch) => {
      const k = grouped.has(ch.volumeId || '') ? (ch.volumeId || '') : '';
      grouped.get(k).push(ch);
    });

    let tocHtml = '';
    if (!chapters.length) {
      tocHtml = '<p style="color:#777;">Truyện hiện chưa có chương nào.</p>';
    } else {
      vols.forEach((v) => {
        const list = grouped.get(v.id) || [];
        if (!list.length) return;
        tocHtml += `<div class="toc-vol-title">${esc(v.name)} (${list.length} chương)</div><ul class="toc-list">`;
        list.forEach((ch) => {
          const chVoted = Boolean(localStorage.getItem('yn_voted_ch_' + ch.id));
          tocHtml += `<li><a href="/truyen/${esc(novel.slug)}/${esc(ch.id)}"><span class="toc-ch-name">${esc(ch.title)}</span><span class="toc-ch-meta stat-inline">${heartSvg(chVoted)} ${(ch.votes || 0).toLocaleString('vi-VN')}</span></a></li>`;
        });
        tocHtml += `</ul>`;
      });
      const standalone = grouped.get('') || [];
      if (standalone.length) {
        if (vols.length) tocHtml += `<div class="toc-vol-title">Chương lẻ (${standalone.length} chương)</div>`;
        tocHtml += `<ul class="toc-list">`;
        standalone.forEach((ch) => {
          const chVoted = Boolean(localStorage.getItem('yn_voted_ch_' + ch.id));
          tocHtml += `<li><a href="/truyen/${esc(novel.slug)}/${esc(ch.id)}"><span class="toc-ch-name">${esc(ch.title)}</span><span class="toc-ch-meta stat-inline">${heartSvg(chVoted)} ${(ch.votes || 0).toLocaleString('vi-VN')}</span></a></li>`;
        });
        tocHtml += `</ul>`;
      }
    }

    app.innerHTML = `
      <div class="novel-hero">
        <div class="novel-hero-cover">
          ${novel.coverUrl ? `<img src="${esc(novel.coverUrl)}" alt="${esc(novel.title)}" />` : '◈'}
        </div>
        <div class="novel-hero-info">
          <h1 class="novel-hero-title">${esc(novel.title)}</h1>
          <div class="novel-hero-meta">
            ${novel.author ? `<span><strong>Tác giả:</strong> ${esc(novel.author)}</span>` : ''}
            <span class="badge badge-accent">${chapters.length} chương</span>
            <span class="badge">${statusText(novel.status)}</span>
            <span class="badge stat-inline">${ICON_EYE} ${(novel.views || 0).toLocaleString('vi-VN')}</span>
            <span class="badge stat-inline" id="novel-vote-badge">${heartSvg(Boolean(localStorage.getItem('yn_voted_' + novel.id)))} ${(novel.votes || 0).toLocaleString('vi-VN')} vote</span>
            <span class="badge stat-inline">${ICON_CMT} ${(novel.commentCount || 0).toLocaleString('vi-VN')} bình luận</span>
            ${(novel.genres || []).map((g) => `<span class="badge">${esc(g)}</span>`).join('')}
          </div>
          <div class="novel-hero-desc">${esc(novel.description || 'Chưa có văn án.')}</div>
          <div class="cta-row">
            ${first ? `<a href="/truyen/${esc(novel.slug)}/${esc(first.id)}" class="btn btn-primary">Đọc từ đầu</a>` : ''}
            ${latest && latest.id !== first?.id ? `<a href="/truyen/${esc(novel.slug)}/${esc(latest.id)}" class="btn">Chương mới nhất</a>` : ''}
            <button type="button" id="novel-cmts-btn" class="btn stat-inline">${ICON_CMT} Bình luận (${(novel.commentCount || 0).toLocaleString('vi-VN')})</button>
            <button type="button" id="novel-vote-btn" class="btn stat-inline ${localStorage.getItem('yn_voted_' + novel.id) ? 'btn-voted' : ''}">${heartSvg(Boolean(localStorage.getItem('yn_voted_' + novel.id)))} ${localStorage.getItem('yn_voted_' + novel.id) ? 'Đã vote' : 'Vote cho truyện'}</button>
            <button type="button" id="novel-follow-btn" class="btn stat-inline ${novel.following ? 'btn-voted' : ''}">${bellSvg(novel.following)} ${novel.following ? 'Đang theo dõi' : 'Theo dõi truyện'} (${(novel.followerCount || 0).toLocaleString('vi-VN')})</button>
            ${siteInfo.authed ? `<a href="/admin/novel/${esc(novel.id)}" class="btn">+ Đăng chương</a>` : ''}
          </div>
        </div>
      </div>

      <section class="toc-section">
        <h2 class="toc-heading">◈ Mục lục (${chapters.length} chương)</h2>
        ${tocHtml}
      </section>
    `;

    const novelCmtsBtn = document.getElementById('novel-cmts-btn');
    if (novelCmtsBtn) {
      novelCmtsBtn.addEventListener('click', async () => {
        topbarModalTitle.textContent = `Bình luận — ${novel.title}`;
        topbarModalBody.innerHTML = `<p style="color:#777;">Đang tải bình luận...</p>`;
        topbarModal.classList.add('is-open');
        try {
          const list = await api(`/api/novels/${encodeURIComponent(novel.id)}/comments`);
          if (!list.length) {
            topbarModalBody.innerHTML = `<p style="color:#777;font-size:14px;">Truyện hiện chưa có bình luận nào.</p>`;
            return;
          }
          const chMap = new Map(chapters.map((c) => [c.id, c.title]));
          const fmtTime = (iso) => {
            try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); }
            catch { return ''; }
          };
          topbarModalBody.innerHTML = `
            <div class="cmt-list">
              ${list
                .map(
                  (c) => `
                <div class="cmt-item">
                  <div class="cmt-item-head" style="flex-wrap:wrap;">
                    <strong>${esc(c.authorName)}</strong>
                    <span class="cmt-time">${esc(fmtTime(c.createdAt))}</span>
                    <a href="/truyen/${esc(novel.slug)}/${esc(c.chapterId)}" style="margin-left:auto;font-size:12px;color:var(--accent);text-decoration:none;font-weight:600;">${esc(chMap.get(c.chapterId) || 'Xem chương')} ↗</a>
                  </div>
                  ${c.lineIndex >= 0 && c.linePreview ? `<div class="cmt-line-preview">“${esc(c.linePreview)}...”</div>` : ''}
                  <div class="cmt-item-body">${esc(c.content).replace(/\n/g, '<br>')}</div>
                </div>`
                )
                .join('')}
            </div>
          `;
        } catch {
          topbarModalBody.innerHTML = `<p style="color:#b91c1c;">Không tải được bình luận.</p>`;
        }
      });
    }

    const voteBtn = document.getElementById('novel-vote-btn');
    if (voteBtn) {
      voteBtn.addEventListener('click', async () => {
        if (!siteInfo.reader) {
          if (confirm('Bạn cần đăng nhập Google để vote truyện. Đăng nhập ngay?')) startGoogleLogin();
          return;
        }
        const key = 'yn_voted_' + novel.id;
        const already = Boolean(localStorage.getItem(key));
        try {
          const res = await api(`/api/novels/${encodeURIComponent(novel.id)}/vote`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ delta: already ? -1 : 1 }),
          });
          if (already) localStorage.removeItem(key);
          else localStorage.setItem(key, '1');
          voteBtn.classList.toggle('btn-voted', !already);
          voteBtn.innerHTML = `${heartSvg(!already)} ${!already ? 'Đã vote' : 'Vote cho truyện'}`;
          document.getElementById('novel-vote-badge').innerHTML = `${heartSvg(!already)} ${(res.votes || 0).toLocaleString('vi-VN')} vote`;
        } catch (err) {
          alert(err.message);
        }
      });
    }

    const followBtn = document.getElementById('novel-follow-btn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!siteInfo.reader) {
          if (confirm('Bạn cần đăng nhập Google để theo dõi và nhận thông báo khi có chương mới. Đăng nhập ngay?')) {
            startGoogleLogin();
          }
          return;
        }
        try {
          const res = await api(`/api/novels/${encodeURIComponent(novel.id)}/follow`, { method: 'POST' });
          followBtn.classList.toggle('btn-voted', res.following);
          followBtn.innerHTML = `${bellSvg(res.following)} ${res.following ? 'Đang theo dõi' : 'Theo dõi truyện'} (${(res.followerCount || 0).toLocaleString('vi-VN')})`;
        } catch (err) {
          alert(err.message);
        }
      });
    }
  }

  /* ---------------- 3. CHAPTER READER ---------------- */
  async function renderChapter(slug, chapterId) {
    const data = await api(`/api/novels/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}`);
    const { novel, chapter, prev, next, toc } = data;
    document.title = `${chapter.title} — ${novel.title}`;

    const navHtml = `
      <div class="reader-nav-bar">
        ${prev ? `<a href="/truyen/${esc(novel.slug)}/${esc(prev.id)}" class="btn btn-sm">← Chương trước</a>` : `<span class="btn btn-sm is-disabled">← Chương trước</span>`}
        <button type="button" class="btn btn-sm js-open-toc">◈ Mục lục (${toc.length})</button>
        ${next ? `<a href="/truyen/${esc(novel.slug)}/${esc(next.id)}" class="btn btn-sm btn-primary">Chương sau →</a>` : `<span class="btn btn-sm is-disabled">Chương sau →</span>`}
      </div>
    `;

    const savedTheme = localStorage.getItem('yn_reader_theme') || 'light';
    const savedSize = Number(localStorage.getItem('yn_reader_fs')) || 18;
    const savedFont = localStorage.getItem('yn_reader_font') || "'Lora', Georgia, serif";

    app.innerHTML = `
      <article class="reader-shell theme-${esc(savedTheme)}" id="reader-shell">
        <div class="reader-top-meta">
          <a href="/truyen/${esc(novel.slug)}" class="reader-novel-link">◈ ${esc(novel.title)}</a>
          <h1 class="reader-chapter-title">${esc(chapter.title)}</h1>
          <div class="reader-tools">
            <button type="button" class="tool-btn" data-theme="light">Sáng</button>
            <button type="button" class="tool-btn" data-theme="sepia">Sepia</button>
            <button type="button" class="tool-btn" data-theme="dark">Tối</button>
            <button type="button" class="tool-btn" data-fs="-1">A-</button>
            <button type="button" class="tool-btn" data-fs="1">A+</button>
            <select id="reader-font-select" class="tool-select" aria-label="Chọn font chữ">
              <option value="'Lora', Georgia, serif">Lora (Cổ điển)</option>
              <option value="'Merriweather', Georgia, serif">Merriweather (Rõ nét)</option>
              <option value="'Inter', system-ui, sans-serif">Inter (Hiện đại)</option>
              <option value="'Nunito', system-ui, sans-serif">Nunito (Mềm mại)</option>
            </select>
          </div>
          <div class="reader-vote-bar">
            <button type="button" id="reader-vote-btn" class="btn btn-sm stat-inline ${localStorage.getItem('yn_voted_ch_' + chapter.id) ? 'btn-voted' : ''}">
              ${heartSvg(Boolean(localStorage.getItem('yn_voted_ch_' + chapter.id)))} ${localStorage.getItem('yn_voted_ch_' + chapter.id) ? 'Đã vote' : 'Vote chương này'} (<span id="reader-vote-count">${(chapter.votes || 0).toLocaleString('vi-VN')}</span>)
            </button>
            <span class="reader-stat-pill">${ICON_EYE} ${(chapter.views || 0).toLocaleString('vi-VN')}</span>
          </div>
        </div>

        ${navHtml}
        <div class="reader-body" id="reader-body" style="font-size:${savedSize}px;font-family:${esc(savedFont)};">
          ${chapter.content}
        </div>
        ${navHtml}

        <section class="chapter-comments" id="chapter-comments">
          <h3 class="cmt-section-title">◈ Bình luận chương (<span id="chapter-cmt-total">0</span>)</h3>
          ${
            siteInfo.reader
              ? `<div class="cmt-form" id="chapter-cmt-form">
                  <div style="font-size:13px;opacity:0.8;">Bình luận với tên: <strong id="ch-author-label">${esc(siteInfo.reader.name)}</strong>${!siteInfo.reader.hasCustomName ? ' · <span style="opacity:0.75;">(bạn có thể đặt tên riêng bên dưới hoặc trong Tài khoản)</span>' : ''}</div>
                  ${!siteInfo.reader.hasCustomName ? `<input type="text" id="chapter-cmt-nick" class="input" placeholder="Đặt tên hiển thị của bạn trên web (tùy chọn)" />` : ''}
                  <textarea id="chapter-cmt-text" class="textarea" rows="3" placeholder="Viết cảm nghĩ của bạn về chương này... (hoặc bấm vào chữ ở đoạn văn để bình luận theo dòng)"></textarea>
                  <div style="display:flex;justify-content:flex-end;">
                    <button type="button" id="chapter-cmt-send" class="btn btn-primary btn-sm">Gửi bình luận</button>
                  </div>
                  <div id="chapter-cmt-err" class="toast toast-err"></div>
                </div>`
              : `<div class="cmt-login-box" style="margin-bottom:16px;padding:12px 14px;border-radius:10px;background:rgba(128,128,128,0.08);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                  <span style="font-size:13.5px;">Đăng nhập bằng tài khoản Google để bình luận và vote chương.</span>
                  <button type="button" class="btn btn-primary btn-sm js-google-login">Đăng nhập Google</button>
                </div>`
          }
          <div class="cmt-list" id="chapter-cmt-list"></div>
        </section>
      </article>
    `;

    document.querySelectorAll('.js-open-toc').forEach((btn) => {
      btn.addEventListener('click', () => openTocModal(novel, toc, chapter.id));
    });

    const shell = document.getElementById('reader-shell');
    const body = document.getElementById('reader-body');

    // Anti-copy protection for chapter content (keep comment inputs usable)
    const blockIfReader = (e) => {
      if (e.target && e.target.closest('input, textarea')) return;
      e.preventDefault();
    };
    body.addEventListener('copy', blockIfReader);
    body.addEventListener('cut', blockIfReader);
    body.addEventListener('contextmenu', blockIfReader);
    body.addEventListener('selectstart', blockIfReader);
    body.addEventListener('dragstart', blockIfReader);
    shell.addEventListener('copy', blockIfReader);
    shell.addEventListener('contextmenu', blockIfReader);
    shell.tabIndex = -1;
    const onReaderKeyDown = (e) => {
      if (!document.getElementById('reader-body')) {
        document.removeEventListener('keydown', onReaderKeyDown);
        return;
      }
      if (e.target && e.target.closest('input, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && /^(c|x|a|s|u)$/i.test(e.key)) {
        e.preventDefault();
      }
    };
    document.addEventListener('keydown', onReaderKeyDown);
    const readerVoteBtn = document.getElementById('reader-vote-btn');
    if (readerVoteBtn) {
      readerVoteBtn.addEventListener('click', async () => {
        if (!siteInfo.reader) {
          if (confirm('Bạn cần đăng nhập Google để vote chương. Đăng nhập ngay?')) startGoogleLogin();
          return;
        }
        const key = 'yn_voted_ch_' + chapter.id;
        const already = Boolean(localStorage.getItem(key));
        try {
          const res = await api(`/api/chapters/${encodeURIComponent(chapter.id)}/vote`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ delta: already ? -1 : 1 }),
          });
          if (already) localStorage.removeItem(key);
          else localStorage.setItem(key, '1');
          readerVoteBtn.classList.toggle('btn-voted', !already);
          readerVoteBtn.innerHTML = `${heartSvg(!already)} ${!already ? 'Đã vote' : 'Vote chương này'} (<span id="reader-vote-count">${(res.votes || 0).toLocaleString('vi-VN')}</span>)`;
        } catch (err) {
          alert(err.message);
        }
      });
    }
    shell.querySelectorAll('.js-google-login').forEach((b) => {
      b.addEventListener('click', startGoogleLogin);
    });
    document.querySelectorAll('[data-theme]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = b.dataset.theme;
        shell.classList.remove('theme-light', 'theme-sepia', 'theme-dark');
        shell.classList.add('theme-' + t);
        localStorage.setItem('yn_reader_theme', t);
      });
    });
    document.querySelectorAll('[data-fs]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = parseInt(body.style.fontSize, 10) || 18;
        const nextSize = Math.min(28, Math.max(14, cur + Number(b.dataset.fs)));
        body.style.fontSize = nextSize + 'px';
        localStorage.setItem('yn_reader_fs', nextSize);
      });
    });
    const fontSelect = document.getElementById('reader-font-select');
    if (fontSelect) {
      fontSelect.value = savedFont;
      fontSelect.addEventListener('change', () => {
        body.style.fontFamily = fontSelect.value;
        localStorage.setItem('yn_reader_font', fontSelect.value);
      });
    }

    // Per-line & Chapter Comments
    const cmtModal = document.getElementById('cmt-modal');
    const cmtModalTitle = document.getElementById('cmt-modal-title');
    const cmtModalBody = document.getElementById('cmt-modal-body');
    const closeCmtModal = () => cmtModal.classList.remove('is-open');
    document.getElementById('cmt-close').onclick = closeCmtModal;
    document.getElementById('cmt-backdrop').onclick = closeCmtModal;

    const lineNodes = [];
    let lineCounter = 0;
    const isBlockEl = (el) => /^(P|DIV|H2|H3|BLOCKQUOTE|LI)$/.test(el.tagName);
    // Normalize any bare text nodes at top level of #reader-body into <p>
    Array.from(body.childNodes).forEach((node) => {
      if (node.nodeType === 3 && node.textContent.trim()) {
        const p = document.createElement('p');
        p.textContent = node.textContent.trim();
        body.replaceChild(p, node);
      }
    });
    body.querySelectorAll('p, div, h2, h3, blockquote, li').forEach((el) => {
      if (Array.from(el.children).some(isBlockEl)) return;
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const idx = lineCounter++;
      el.classList.add('reader-line');
      el.dataset.lineIdx = String(idx);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'line-cmt-btn';
      btn.dataset.line = String(idx);
      btn.title = 'Bình luận dòng này';
      btn.innerHTML = `<span class="line-cmt-icon">💬</span><span class="line-cmt-count"></span>`;
      el.appendChild(btn);
      lineNodes.push({ idx, text: txt, btn });
    });

    let allComments = [];
    let activeLineIdx = null;

    function formatTime(iso) {
      try {
        return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
      } catch {
        return '';
      }
    }

    function renderOneComment(c, replyTargetId, isReply = false, showQuote = false) {
      return `
        <div class="cmt-item" data-cmt-id="${esc(c.id)}">
          <div class="cmt-item-head">
            <strong>${esc(c.authorName)}</strong>
            <span class="cmt-time">${esc(formatTime(c.createdAt))}</span>
            ${siteInfo.reader ? `<button type="button" class="cmt-reply-btn" data-reply-cmt="${esc(replyTargetId)}" data-reply-author="${esc(c.authorName)}">Trả lời</button>` : ''}
            ${c.isMine || siteInfo.authed ? `<button type="button" class="cmt-del-btn" data-del-cmt="${esc(c.id)}">Xóa</button>` : ''}
          </div>
          ${showQuote && c.lineIndex >= 0 && c.linePreview ? `<div class="cmt-line-preview">“${esc(c.linePreview)}...”</div>` : ''}
          <div class="cmt-item-body">${esc(c.content).replace(/\n/g, '<br>')}</div>
          ${!isReply ? `<div class="cmt-reply-slot" id="reply-slot-${esc(c.id)}"></div>` : ''}
        </div>
      `;
    }

    function renderCommentCards(list, showQuote = false) {
      const roots = list.filter((c) => !c.parentId);
      const repliesByParent = new Map();
      list.forEach((c) => {
        if (c.parentId) {
          if (!repliesByParent.has(c.parentId)) repliesByParent.set(c.parentId, []);
          repliesByParent.get(c.parentId).push(c);
        }
      });
      if (!roots.length) return `<p class="cmt-empty">Chưa có bình luận nào. Hãy là người đầu tiên bình luận!</p>`;
      return roots
        .map((c) => {
          const reps = repliesByParent.get(c.id) || [];
          const rootHtml = renderOneComment(c, c.id, false, showQuote);
          if (!reps.length) return rootHtml;
          return `<div class="cmt-thread">${rootHtml}<div class="cmt-replies">${reps.map((r) => renderOneComment(r, c.id, true, false)).join('')}</div></div>`;
        })
        .join('');
    }

    function refreshCommentViews() {
      const byLine = new Map();
      allComments.forEach((c) => {
        if (c.lineIndex >= 0) {
          if (!byLine.has(c.lineIndex)) byLine.set(c.lineIndex, []);
          byLine.get(c.lineIndex).push(c);
        }
      });

      lineNodes.forEach(({ idx, btn }) => {
        const cnt = (byLine.get(idx) || []).length;
        btn.classList.toggle('has-comments', cnt > 0);
        btn.querySelector('.line-cmt-count').textContent = cnt > 0 ? String(cnt) : '';
      });

      document.getElementById('chapter-cmt-total').textContent = String(allComments.length);
      const listEl = document.getElementById('chapter-cmt-list');
      listEl.innerHTML = renderCommentCards(allComments, true);

      if (activeLineIdx !== null && cmtModal.classList.contains('is-open')) {
        openLineModal(activeLineIdx);
      }
    }

    function openLineModal(idx) {
      activeLineIdx = idx;
      const node = lineNodes.find((n) => n.idx === idx);
      const lineComments = allComments.filter((c) => c.lineIndex === idx);
      cmtModalTitle.textContent = `Bình luận dòng (${lineComments.length})`;
      cmtModalBody.innerHTML = `
        <blockquote class="cmt-quote">${esc(node ? node.text.slice(0, 180) : '')}${node && node.text.length > 180 ? '...' : ''}</blockquote>
        <div class="cmt-list" id="modal-cmt-list">${renderCommentCards(lineComments)}</div>
        ${
          siteInfo.reader
            ? `<div class="cmt-form" style="margin-top:14px;">
                <div style="font-size:12.5px;color:#666;">Bình luận với tên: <strong>${esc(siteInfo.reader.name)}</strong></div>
                <textarea id="modal-cmt-text" class="textarea" rows="3" placeholder="Viết bình luận cho dòng này..."></textarea>
                <div style="display:flex;justify-content:flex-end;">
                  <button type="button" id="modal-cmt-send" class="btn btn-primary btn-sm">Gửi bình luận</button>
                </div>
                <div id="modal-cmt-err" class="toast toast-err"></div>
              </div>`
            : `<div style="margin-top:14px;padding:12px;border-radius:10px;background:#f8f5f6;text-align:center;">
                <p style="font-size:13.5px;margin:0 0 10px;color:#555;">Vui lòng đăng nhập Google để bình luận dòng này.</p>
                <button type="button" id="modal-google-login" class="btn btn-primary btn-sm">Đăng nhập Google</button>
              </div>`
        }
      `;
      cmtModal.classList.add('is-open');

      const modalLoginBtn = document.getElementById('modal-google-login');
      if (modalLoginBtn) modalLoginBtn.onclick = startGoogleLogin;

      const modalSendBtn = document.getElementById('modal-cmt-send');
      if (modalSendBtn) {
        modalSendBtn.onclick = async () => {
          const content = document.getElementById('modal-cmt-text').value.trim();
          const errEl = document.getElementById('modal-cmt-err');
          errEl.style.display = 'none';
          if (!content) {
            errEl.textContent = 'Vui lòng nhập nội dung bình luận.';
            errEl.style.display = 'block';
            return;
          }
          try {
            const created = await api(`/api/chapters/${encodeURIComponent(chapter.id)}/comments`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                novelId: novel.id,
                lineIndex: idx,
                linePreview: node ? node.text.slice(0, 140) : '',
                content,
              }),
            });
            allComments.push(created);
            refreshCommentViews();
          } catch (err) {
            errEl.textContent = err.message;
            errEl.style.display = 'block';
          }
        };
      }
    }

    body.addEventListener('click', (e) => {
      const btn = e.target.closest('.line-cmt-btn');
      if (btn) {
        openLineModal(Number(btn.dataset.line));
        return;
      }
      const lineEl = e.target.closest('.reader-line');
      const wasSelected = lineEl && lineEl.classList.contains('is-selected');
      body.querySelectorAll('.reader-line.is-selected').forEach((el) => el.classList.remove('is-selected'));
      if (lineEl && !wasSelected) {
        lineEl.classList.add('is-selected');
      }
    });

    const handleCommentActions = async (e) => {
      const del = e.target.closest('[data-del-cmt]');
      if (del) {
        const cid = del.dataset.delCmt;
        if (!confirm('Xóa bình luận này?')) return;
        try {
          await api(`/api/reader/comments/${encodeURIComponent(cid)}`, { method: 'DELETE' });
          allComments = allComments.filter((c) => c.id !== cid && c.parentId !== cid);
          refreshCommentViews();
        } catch (err) {
          alert(err.message);
        }
        return;
      }

      const repBtn = e.target.closest('[data-reply-cmt]');
      if (repBtn) {
        if (!siteInfo.reader) {
          if (confirm('Bạn cần đăng nhập Google để trả lời bình luận. Đăng nhập ngay?')) startGoogleLogin();
          return;
        }
        const parentId = repBtn.dataset.replyCmt;
        const replyAuthor = repBtn.dataset.replyAuthor || '';
        const rootContainer = repBtn.closest('#cmt-modal-body') || shell;
        const slot = rootContainer.querySelector(`#reply-slot-${parentId}`);
        if (!slot) return;
        if (slot.innerHTML.trim()) {
          slot.innerHTML = '';
          return;
        }
        const parentObj = allComments.find((c) => c.id === parentId);
        const lineIdx = parentObj ? parentObj.lineIndex : -1;
        slot.innerHTML = `
          <div class="cmt-reply-box">
            <textarea class="textarea js-reply-text" rows="2" placeholder="Trả lời ${esc(replyAuthor)}...">@${esc(replyAuthor)} </textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              <button type="button" class="btn btn-sm js-reply-cancel">Hủy</button>
              <button type="button" class="btn btn-primary btn-sm js-reply-send">Gửi trả lời</button>
            </div>
          </div>
        `;
        const ta = slot.querySelector('.js-reply-text');
        ta.focus();
        slot.querySelector('.js-reply-cancel').onclick = () => { slot.innerHTML = ''; };
        slot.querySelector('.js-reply-send').onclick = async () => {
          const content = ta.value.trim();
          if (!content) return;
          try {
            const created = await api(`/api/chapters/${encodeURIComponent(chapter.id)}/comments`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                novelId: novel.id,
                parentId,
                lineIndex: lineIdx,
                linePreview: parentObj ? parentObj.linePreview : '',
                content,
              }),
            });
            allComments.push(created);
            refreshCommentViews();
          } catch (err) {
            alert(err.message);
          }
        };
      }
    };
    shell.addEventListener('click', handleCommentActions);
    cmtModalBody.onclick = handleCommentActions;

    const chSendBtn = document.getElementById('chapter-cmt-send');
    if (chSendBtn) {
      chSendBtn.addEventListener('click', async () => {
        const textEl = document.getElementById('chapter-cmt-text');
        const nickEl = document.getElementById('chapter-cmt-nick');
        const content = textEl.value.trim();
        const errEl = document.getElementById('chapter-cmt-err');
        errEl.style.display = 'none';
        if (!content) {
          errEl.textContent = 'Vui lòng nhập nội dung bình luận.';
          errEl.style.display = 'block';
          return;
        }
        try {
          const authorName = nickEl ? nickEl.value.trim() : '';
          const created = await api(`/api/chapters/${encodeURIComponent(chapter.id)}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              novelId: novel.id,
              lineIndex: -1,
              authorName,
              content,
            }),
          });
          if (authorName && siteInfo.reader) {
            siteInfo.reader.name = authorName;
            siteInfo.reader.hasCustomName = true;
            const lbl = document.getElementById('ch-author-label');
            if (lbl) lbl.textContent = authorName;
            if (nickEl) nickEl.remove();
          }
          textEl.value = '';
          allComments.push(created);
          refreshCommentViews();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
        }
      });
    }

    try {
      allComments = await api(`/api/chapters/${encodeURIComponent(chapter.id)}/comments`);
      refreshCommentViews();
    } catch {}
  }

  /* ---------------- 4. ADMIN DASHBOARD ---------------- */
  async function ensureAdminAuth() {
    await loadSiteInfo();
    if (siteInfo.authed) return true;
    app.innerHTML = `
      <div class="admin-wrap" style="max-width:420px;margin-top:40px;">
        <div class="admin-card">
          <h1 class="admin-title" style="margin-bottom:16px;">◈ Đăng nhập quản trị</h1>
          <div id="login-err" class="toast toast-err"></div>
          <div class="field">
            <label>Mật khẩu</label>
            <input type="password" id="admin-pw" class="input" value="" placeholder="Nhập mật khẩu..." />
          </div>
          <button type="button" id="login-btn" class="btn btn-primary" style="width:100%;">Đăng nhập</button>
        </div>
      </div>
    `;
    return new Promise((resolve) => {
      const submit = async () => {
        const pw = document.getElementById('admin-pw').value;
        try {
          await api('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw }),
          });
          siteInfo.authed = true;
          resolve(true);
        } catch (err) {
          const box = document.getElementById('login-err');
          box.textContent = err.message;
          box.classList.add('is-show');
        }
      };
      document.getElementById('login-btn').addEventListener('click', submit);
      document.getElementById('admin-pw').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });
    });
  }

  async function renderAdminHome() {
    if (!(await ensureAdminAuth())) return;
    document.title = `Quản lý truyện — ${siteInfo.siteTitle}`;
    const novels = await api('/api/novels');

    app.innerHTML = `
      <div class="admin-wrap">
        <div class="admin-header">
          <h1 class="admin-title">◈ Quản Lý Truyện</h1>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="toggle-new-novel" class="btn btn-primary">+ Tạo truyện mới</button>
            <button type="button" id="toggle-settings" class="btn">Cài đặt web</button>
          </div>
        </div>

        <div id="admin-toast" class="toast"></div>

        <!-- New Novel Form -->
        <div class="admin-card" id="new-novel-card" style="display:none;">
          <h2>Tạo bộ truyện mới</h2>
          <div class="form-row-2">
            <div class="field">
              <label>Tên truyện *</label>
              <input type="text" id="n-title" class="input" placeholder="VD: Khó Kìm Lòng Nổi" />
            </div>
            <div class="field">
              <label>Tác giả</label>
              <input type="text" id="n-author" class="input" placeholder="VD: Thảo Tửu Đích Khiếu Hoa Tử" />
            </div>
          </div>
          <div class="form-row-2">
            <div class="field">
              <label>Tình trạng</label>
              <select id="n-status" class="select">
                <option value="ongoing">Đang tiến hành</option>
                <option value="completed">Hoàn thành</option>
                <option value="hiatus">Tạm ngưng</option>
              </select>
            </div>
            <div class="field">
              <label>Thể loại (cách nhau dấu phẩy)</label>
              <input type="text" id="n-genres" class="input" placeholder="Bách hợp, Niên hạ, Đô thị" />
            </div>
          </div>
          <div class="field">
            <label>Ảnh bìa (tùy chọn)</label>
            <input type="file" id="n-cover-file" accept="image/*" />
            <input type="hidden" id="n-cover-url" />
          </div>
          <div class="field">
            <label>Văn án / Giới thiệu</label>
            <textarea id="n-desc" class="textarea" rows="4" placeholder="Nhập tóm tắt truyện..."></textarea>
          </div>
          <button type="button" id="save-novel-btn" class="btn btn-primary">Lưu &amp; Bắt đầu đăng chương</button>
        </div>

        <!-- Site Settings -->
        <div class="admin-card" id="settings-card" style="display:none;">
          <h2>Cài đặt trang web</h2>
          <div class="form-row-2">
            <div class="field">
              <label>Tên trang web</label>
              <input type="text" id="s-title" class="input" value="${esc(siteInfo.siteTitle)}" />
            </div>
            <div class="field">
              <label>Khẩu hiệu (Tagline)</label>
              <input type="text" id="s-tagline" class="input" value="${esc(siteInfo.siteTagline)}" />
            </div>
          </div>
          <div class="field" style="max-width:300px;">
            <label>Đổi mật khẩu quản trị (để trống nếu giữ nguyên)</label>
            <input type="password" id="s-pw" class="input" placeholder="Mật khẩu mới..." />
          </div>
          <button type="button" id="save-settings-btn" class="btn btn-primary">Lưu cài đặt</button>
        </div>

        <!-- Novels List -->
        <div class="admin-card">
          <h2>Danh sách truyện (${novels.length})</h2>
          ${
            novels.length
              ? novels
                  .map(
                    (n) => `
              <div class="chapter-admin-row">
                <div>
                  <div style="font-weight:700;font-size:16px;">${esc(n.title)}</div>
                  <div style="font-size:12.5px;color:#666;">${esc(n.author || 'Chưa rõ tác giả')} · ${n.chapterCount} chương · ${statusText(n.status)}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <a href="/admin/novel/${esc(n.id)}/chapter" class="btn btn-sm btn-primary">+ Đăng chương</a>
                  <a href="/admin/novel/${esc(n.id)}" class="btn btn-sm">Quản lý chương</a>
                  <a href="/truyen/${esc(n.slug)}" class="btn btn-sm">Xem truyện</a>
                  <button type="button" class="btn btn-sm btn-danger js-del-novel" data-id="${esc(n.id)}">Xóa</button>
                </div>
              </div>`
                  )
                  .join('')
              : '<p style="color:#666;">Chưa có truyện nào. Bấm "+ Tạo truyện mới" ở trên để bắt đầu.</p>'
          }
        </div>
      </div>
    `;

    const showToast = (msg, ok = true) => {
      const t = document.getElementById('admin-toast');
      t.className = `toast is-show ${ok ? 'toast-ok' : 'toast-err'}`;
      t.textContent = msg;
    };

    document.getElementById('toggle-new-novel').addEventListener('click', () => {
      const c = document.getElementById('new-novel-card');
      c.style.display = c.style.display === 'none' ? 'block' : 'none';
    });
    document.getElementById('toggle-settings').addEventListener('click', () => {
      const c = document.getElementById('settings-card');
      c.style.display = c.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('n-cover-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const dataBase64 = await fileToBase64(file);
      const res = await api('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataBase64 }),
      });
      document.getElementById('n-cover-url').value = res.url;
      showToast('Đã tải ảnh bìa lên!');
    });

    document.getElementById('save-novel-btn').addEventListener('click', async () => {
      try {
        const novel = await api('/api/admin/novels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: document.getElementById('n-title').value,
            author: document.getElementById('n-author').value,
            status: document.getElementById('n-status').value,
            genres: document.getElementById('n-genres').value,
            coverUrl: document.getElementById('n-cover-url').value,
            description: document.getElementById('n-desc').value,
          }),
        });
        navigate(`/admin/novel/${novel.id}/chapter`);
      } catch (err) {
        showToast(err.message, false);
      }
    });

    document.getElementById('save-settings-btn').addEventListener('click', async () => {
      try {
        const payload = {
          siteTitle: document.getElementById('s-title').value,
          siteTagline: document.getElementById('s-tagline').value,
        };
        const pw = document.getElementById('s-pw').value;
        if (pw) payload.adminPassword = pw;
        await api('/api/admin/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        await loadSiteInfo();
        showToast('Đã lưu cài đặt trang web!');
      } catch (err) {
        showToast(err.message, false);
      }
    });

    document.querySelectorAll('.js-del-novel').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Xóa truyện này và toàn bộ các chương bên trong?')) return;
        await api(`/api/admin/novels/${btn.dataset.id}`, { method: 'DELETE' });
        renderAdminHome();
      });
    });
  }

  async function renderAdminNovelManage(novelId) {
    if (!(await ensureAdminAuth())) return;
    const { novel, chapters } = await api(`/api/novels/${encodeURIComponent(novelId)}?all=1`);
    document.title = `Quản lý chương — ${novel.title}`;

    app.innerHTML = `
      <div class="admin-wrap">
        <div class="admin-header">
          <div>
            <a href="/admin" style="font-size:13px;color:#666;text-decoration:none;">‹ Quay lại danh sách truyện</a>
            <h1 class="admin-title" style="margin-top:4px;">◈ ${esc(novel.title)}</h1>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="toggle-edit-novel" class="btn">✎ Sửa thông tin truyện</button>
            <button type="button" id="add-vol-btn" class="btn">+ Tạo tập</button>
            <a href="/truyen/${esc(novel.slug)}" class="btn">Xem mục lục ngoài web ↗</a>
            <a href="/admin/novel/${esc(novel.id)}/chapter" class="btn btn-primary">+ Đăng chương mới</a>
          </div>
        </div>

        <div id="novel-toast" class="toast"></div>

        <div class="admin-card" id="edit-novel-card" style="display:none;">
          <h2>Chỉnh sửa thông tin truyện</h2>
          <div class="form-row-2">
            <div class="field">
              <label>Tên truyện *</label>
              <input type="text" id="en-title" class="input" value="${esc(novel.title)}" />
            </div>
            <div class="field">
              <label>Tác giả</label>
              <input type="text" id="en-author" class="input" value="${esc(novel.author || '')}" />
            </div>
          </div>
          <div class="form-row-2">
            <div class="field">
              <label>Trạng thái</label>
              <select id="en-status" class="select">
                <option value="ongoing" ${novel.status === 'ongoing' ? 'selected' : ''}>Đang tiến hành</option>
                <option value="completed" ${novel.status === 'completed' ? 'selected' : ''}>Hoàn thành</option>
                <option value="hiatus" ${novel.status === 'hiatus' ? 'selected' : ''}>Tạm ngưng</option>
              </select>
            </div>
            <div class="field">
              <label>Thể loại (cách nhau bằng dấu phẩy)</label>
              <input type="text" id="en-genres" class="input" value="${esc((novel.genres || []).join(', '))}" />
            </div>
          </div>
          <div class="field">
            <label>Ảnh bìa (tải file lên hoặc dán link ảnh)</label>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <input type="file" id="en-cover-file" accept="image/*" style="max-width:240px;" />
              <input type="text" id="en-cover-url" class="input" style="flex:1;min-width:200px;" value="${esc(novel.coverUrl || '')}" placeholder="Hoặc dán URL ảnh bìa..." />
            </div>
          </div>
          <div class="field">
            <label>Văn án / Giới thiệu</label>
            <textarea id="en-desc" class="textarea" rows="6">${esc(novel.description || '')}</textarea>
          </div>
          <button type="button" id="update-novel-btn" class="btn btn-primary">Lưu thông tin truyện</button>
        </div>

        <div class="admin-card">
          <h2>Danh sách chương (${chapters.length}) — Mục lục tự động đồng bộ</h2>
          ${
            chapters.length
              ? chapters
                  .map(
                    (ch, idx) => `
              <div class="chapter-admin-row">
                <div>
                  <div style="font-weight:600;">${esc(ch.title)}</div>
                  <div style="font-size:12px;color:#777;">
                    ${ch.status === 'draft' ? '<span class="badge">Bản nháp</span>' : '<span class="badge badge-accent">Đã đăng</span>'}
                    · ${(ch.wordCount || 0).toLocaleString('vi-VN')} từ
                  </div>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  ${idx > 0 ? `<button type="button" class="btn btn-sm js-move" data-idx="${idx}" data-dir="-1" title="Lên">↑</button>` : ''}
                  ${idx < chapters.length - 1 ? `<button type="button" class="btn btn-sm js-move" data-idx="${idx}" data-dir="1" title="Xuống">↓</button>` : ''}
                  <a href="/admin/novel/${esc(novel.id)}/chapter/${esc(ch.id)}" class="btn btn-sm">Sửa</a>
                  <button type="button" class="btn btn-sm btn-danger js-del-ch" data-id="${esc(ch.id)}">Xóa</button>
                </div>
              </div>`
                  )
                  .join('')
              : '<p style="color:#666;">Chưa có chương nào. Hãy bấm "+ Đăng chương mới".</p>'
          }
        </div>
      </div>
    `;

    document.getElementById('add-vol-btn').addEventListener('click', async () => {
      const name = prompt('Nhập tên tập mới (VD: Tập 1: Khởi đầu):');
      if (!name || !name.trim()) return;
      await api(`/api/admin/novels/${novel.id}/volumes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      renderAdminNovelManage(novelId);
    });

    const showNovelToast = (msg, ok = true) => {
      const t = document.getElementById('novel-toast');
      t.className = `toast is-show ${ok ? 'toast-ok' : 'toast-err'}`;
      t.textContent = msg;
    };

    document.getElementById('toggle-edit-novel').addEventListener('click', () => {
      const c = document.getElementById('edit-novel-card');
      c.style.display = c.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('en-cover-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const dataBase64 = await fileToBase64(file);
      const res = await api('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataBase64 }),
      });
      document.getElementById('en-cover-url').value = res.url;
      showNovelToast('Đã tải ảnh bìa mới lên!');
    });

    document.getElementById('update-novel-btn').addEventListener('click', async () => {
      try {
        await api(`/api/admin/novels/${novel.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: document.getElementById('en-title').value,
            author: document.getElementById('en-author').value,
            status: document.getElementById('en-status').value,
            genres: document.getElementById('en-genres').value,
            coverUrl: document.getElementById('en-cover-url').value,
            description: document.getElementById('en-desc').value,
          }),
        });
        renderAdminNovelManage(novelId);
      } catch (err) {
        showNovelToast(err.message, false);
      }
    });

    document.querySelectorAll('.js-del-ch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Xóa chương này?')) return;
        await api(`/api/admin/chapters/${btn.dataset.id}`, { method: 'DELETE' });
        renderAdminNovelManage(novelId);
      });
    });

    document.querySelectorAll('.js-move').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const i = Number(btn.dataset.idx);
        const dir = Number(btn.dataset.dir);
        const copy = [...chapters];
        const tmp = copy[i];
        copy[i] = copy[i + dir];
        copy[i + dir] = tmp;
        const items = copy.map((c, orderIdx) => ({ id: c.id, order: orderIdx + 1 }));
        await api('/api/admin/chapters/reorder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        renderAdminNovelManage(novelId);
      });
    });
  }

  async function renderAdminChapterEditor(novelId, chapterId) {
    if (!(await ensureAdminAuth())) return;
    const { novel, chapters } = await api(`/api/novels/${encodeURIComponent(novelId)}?all=1`);
    let current = null;
    if (chapterId) {
      const detail = await api(`/api/novels/${encodeURIComponent(novel.slug)}/chapters/${encodeURIComponent(chapterId)}`);
      current = detail.chapter;
    }

    document.title = `${current ? 'Sửa chương' : 'Đăng chương mới'} — ${novel.title}`;
    const vols = novel.volumes || [];

    app.innerHTML = `
      <div class="admin-wrap">
        <div class="admin-header">
          <div>
            <a href="/admin/novel/${esc(novel.id)}" style="font-size:13px;color:#666;text-decoration:none;">‹ Quay lại ${esc(novel.title)}</a>
            <h1 class="admin-title" style="margin-top:4px;">◈ ${current ? 'Chỉnh Sửa Chương Tiểu Thuyết' : 'Đăng Chương Tiểu Thuyết'}</h1>
          </div>
          <div style="display:flex;gap:8px;">
            <a href="/admin/novel/${esc(novel.id)}" class="btn">Hủy</a>
            <button type="button" id="publish-ch-btn" class="btn btn-primary">➤ ${current ? 'Cập nhật chương' : 'Đăng chương'}</button>
          </div>
        </div>

        <div id="ch-toast" class="toast"></div>

        <div class="admin-card">
          <div class="form-row-2">
            <div class="field">
              <label>Thuộc tập (Volume)</label>
              <select id="ch-vol" class="select">
                <option value="">-- Chưa phân tập (Chương lẻ) --</option>
                ${vols.map((v) => `<option value="${esc(v.id)}" ${current?.volumeId === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Chế độ xuất bản</label>
              <select id="ch-status" class="select">
                <option value="publish" ${!current || current.status === 'publish' ? 'selected' : ''}>Xuất bản ngay</option>
                <option value="draft" ${current?.status === 'draft' ? 'selected' : ''}>Lưu bản nháp</option>
              </select>
            </div>
          </div>
          <div class="field" style="margin-bottom:0;">
            <label>Tên chương *</label>
            <input type="text" id="ch-title" class="input" value="${esc(current?.title || '')}" placeholder="VD: Chương ${chapters.length + 1}: Mở đầu" />
          </div>
        </div>

        <div class="admin-card" style="padding:0;overflow:hidden;">
          <div class="editor-toolbar">
            <input type="file" id="docx-file" accept=".docx" hidden />
            <button type="button" class="tb-btn" id="docx-btn">📄 Nhập file Word (.docx)</button>
            <button type="button" class="tb-btn" data-cmd="bold"><b>B</b></button>
            <button type="button" class="tb-btn" data-cmd="italic"><i>I</i></button>
            <button type="button" class="tb-btn" data-cmd="underline"><u>U</u></button>
            <button type="button" class="tb-btn" id="divider-btn">✦ Phân cảnh</button>
            <input type="file" id="inline-img-file" accept="image/*" hidden />
            <button type="button" class="tb-btn" id="inline-img-btn">🖼 Chèn ảnh</button>
            <span class="editor-stats" id="editor-stats">0 từ</span>
          </div>
          <div class="editor-surface" id="editor-surface" contenteditable="true" data-placeholder="Bắt đầu viết chương tiểu thuyết, dán từ Word, hoặc bấm 'Nhập file Word (.docx)'...">${current?.content || ''}</div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
          <a href="/admin/novel/${esc(novel.id)}" class="btn">Hủy</a>
          <button type="button" id="publish-ch-btn-bottom" class="btn btn-primary">➤ ${current ? 'Cập nhật chương' : 'Đăng chương'}</button>
        </div>
      </div>
    `;

    const surface = document.getElementById('editor-surface');
    const stats = document.getElementById('editor-stats');
    const toast = document.getElementById('ch-toast');

    function showToast(msg, ok = true) {
      toast.className = `toast is-show ${ok ? 'toast-ok' : 'toast-err'}`;
      toast.textContent = msg;
    }

    function updateWordCount() {
      const txt = (surface.innerText || '').replace(/\s+/g, ' ').trim();
      const count = txt ? txt.split(' ').length : 0;
      const mins = count ? Math.max(1, Math.ceil(count / 200)) : 0;
      stats.textContent = `${count.toLocaleString('vi-VN')} từ · ~${mins} phút đọc`;
    }
    surface.addEventListener('input', updateWordCount);
    surface.addEventListener('paste', (e) => {
      const html = e.clipboardData && e.clipboardData.getData('text/html');
      if (!html) return;
      e.preventDefault();
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      tmp.querySelectorAll('script, style, meta, link').forEach((n) => n.remove());
      tmp.querySelectorAll('*').forEach((el) => {
        el.removeAttribute('bgcolor');
        if (el.style) {
          el.style.background = '';
          el.style.backgroundColor = '';
          el.style.color = '';
          el.style.fontFamily = '';
          el.style.fontSize = '';
        }
        if (el.getAttribute('style') === '') el.removeAttribute('style');
      });
      document.execCommand('insertHTML', false, tmp.innerHTML);
      updateWordCount();
    });
    updateWordCount();

    document.querySelectorAll('[data-cmd]').forEach((b) => {
      b.addEventListener('click', () => {
        surface.focus();
        document.execCommand(b.dataset.cmd, false, null);
      });
    });

    document.getElementById('divider-btn').addEventListener('click', () => {
      surface.focus();
      document.execCommand('insertHTML', false, '<p class="scene-break">✦ ✦ ✦</p><p><br></p>');
    });

    document.getElementById('inline-img-btn').addEventListener('click', () => {
      document.getElementById('inline-img-file').click();
    });
    document.getElementById('inline-img-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const dataBase64 = await fileToBase64(file);
      const res = await api('/api/admin/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataBase64 }),
      });
      surface.focus();
      document.execCommand('insertHTML', false, `<p><img src="${res.url}" alt="" /></p><p><br></p>`);
      e.target.value = '';
    });

    document.getElementById('docx-btn').addEventListener('click', () => {
      document.getElementById('docx-file').click();
    });
    document.getElementById('docx-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      showToast('Đang nhập file Word (.docx)...');
      try {
        const dataBase64 = await fileToBase64(file);
        const res = await api('/api/admin/import-docx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, dataBase64 }),
        });
        surface.innerHTML = (surface.innerText.trim() ? surface.innerHTML : '') + res.html;
        const titleInput = document.getElementById('ch-title');
        if (!titleInput.value.trim() && res.suggestedTitle) {
          titleInput.value = res.suggestedTitle;
        }
        updateWordCount();
        showToast('Đã nhập xong file Word (.docx)!');
      } catch (err) {
        showToast(err.message, false);
      }
      e.target.value = '';
    });

    async function handlePublishChapter() {
      const title = document.getElementById('ch-title').value.trim();
      const content = surface.innerHTML;
      const volumeId = document.getElementById('ch-vol').value;
      const status = document.getElementById('ch-status').value;

      if (!title) return showToast('Vui lòng nhập tên chương.', false);
      if (!surface.innerText.trim() && !content.includes('<img')) {
        return showToast('Vui lòng nhập nội dung chương.', false);
      }

      try {
        if (current) {
          await api(`/api/admin/chapters/${current.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, content, volumeId, status }),
          });
        } else {
          await api('/api/admin/chapters', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ novelId: novel.id, title, content, volumeId, status }),
          });
        }
        navigate(`/admin/novel/${novel.id}`);
      } catch (err) {
        showToast(err.message, false);
      }
    }

    document.getElementById('publish-ch-btn').addEventListener('click', handlePublishChapter);
    document.getElementById('publish-ch-btn-bottom').addEventListener('click', handlePublishChapter);
  }

  let siteInfoLoaded = false;
  let navProgressEl = document.getElementById('nav-progress');
  if (!navProgressEl) {
    navProgressEl = document.createElement('div');
    navProgressEl.id = 'nav-progress';
    navProgressEl.className = 'nav-progress';
    document.body.appendChild(navProgressEl);
  }

  /* ---------------- ROUTER ---------------- */
  async function render(opts = {}) {
    const scrollTop = Boolean(opts && opts.scrollTop);
    navProgressEl.classList.remove('is-done');
    navProgressEl.classList.add('is-active');
    app.classList.add('is-loading');

    try {
      if ((window.location.hash || '').includes('access_token=')) {
        await handleOAuthCallback();
        siteInfoLoaded = false;
      }
      if (!siteInfoLoaded) {
        await loadSiteInfo();
        siteInfoLoaded = true;
      } else {
        loadSiteInfo();
      }

      const p = window.location.pathname.replace(/\/+$/, '') || '/';
      let handled = false;
      if (p === '/') {
        await renderHome();
        handled = true;
      } else if (p === '/admin') {
        await renderAdminHome();
        handled = true;
      } else {
        let m;
        if ((m = p.match(/^\/admin\/novel\/([^/]+)\/chapter(?:\/([^/]+))?$/))) {
          await renderAdminChapterEditor(m[1], m[2] || '');
          handled = true;
        } else if ((m = p.match(/^\/admin\/novel\/([^/]+)$/))) {
          await renderAdminNovelManage(m[1]);
          handled = true;
        } else if ((m = p.match(/^\/truyen\/([^/]+)\/([^/]+)$/))) {
          await renderChapter(m[1], m[2]);
          handled = true;
        } else if ((m = p.match(/^\/truyen\/([^/]+)$/))) {
          await renderNovel(m[1]);
          handled = true;
        }
      }

      if (!handled) {
        app.innerHTML = `<div class="loading-box">Không tìm thấy trang. <a href="/" style="color:var(--accent);">Về trang chủ</a></div>`;
      }
      if (scrollTop) window.scrollTo(0, 0);
    } catch (err) {
      app.innerHTML = `<div class="loading-box">${esc(err.message)}<br><br><a href="/" class="btn">Về trang chủ</a></div>`;
      if (scrollTop) window.scrollTo(0, 0);
    } finally {
      app.classList.remove('is-loading');
      navProgressEl.classList.remove('is-active');
      navProgressEl.classList.add('is-done');
    }
  }

  render();
})();
