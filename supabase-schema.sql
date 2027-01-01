-- Chạy 1 lần duy nhất trong Supabase -> SQL Editor -> New query -> Run

create table if not exists yn_settings (
  id integer primary key default 1,
  site_title text not null default 'Cá Mặn Không Muốn Xoay Mình',
  site_tagline text not null default 'Góc nhỏ đọc và lưu trữ tiểu thuyết',
  admin_password text not null default 'admin'
);

insert into yn_settings (id, site_title, site_tagline, admin_password)
values (1, 'Cá Mặn Không Muốn Xoay Mình', 'Góc nhỏ đọc và lưu trữ tiểu thuyết', 'admin')
on conflict (id) do nothing;

create table if not exists yn_novels (
  id text primary key,
  slug text unique not null,
  title text not null,
  author text default '',
  status text default 'ongoing',
  genres jsonb default '[]'::jsonb,
  cover_url text default '',
  description text default '',
  volumes jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists yn_chapters (
  id text primary key,
  novel_id text not null references yn_novels(id) on delete cascade,
  volume_id text default '',
  title text not null,
  content text not null default '',
  status text default 'publish',
  chapter_order integer default 0,
  word_count integer default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_yn_chapters_novel on yn_chapters(novel_id, chapter_order);

-- Tạo bucket công khai để lưu ảnh bìa và ảnh minh họa
insert into storage.buckets (id, name, public)
values ('yn-media', 'yn-media', true)
on conflict (id) do update set public = true;
