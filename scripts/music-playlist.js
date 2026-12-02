'use strict';

/**
 * 音乐播放列表自动扫描（Hexo 构建期脚本）
 *
 * 每次 `hexo generate` 之前扫描 source/music/ 下的音频文件，把还没有写进主题配置的曲目
 * 自动追加到播放列表，之后新增音乐只需要把文件丢进目录，不用再改 _config.yml。
 *
 * 规则：
 *   1. themes/Fan/_config.yml 里手写的 playlist 优先，顺序保持不变；
 *   2. 目录里未被收录的文件自动补全 title / artist（先读 ID3 标签，再用文件名推断）；
 *   3. 两者按文件路径去重，同一首歌不会重复出现。
 *
 * 文件名约定（标签和文件名都识别不出歌手时，artist 留空或取 music.autoScanArtist）：
 *   Artist「Title」.mp3   → 歌手 Artist，标题 Title
 *   Artist - Title.mp3    → 歌手 Artist，标题 Title
 *   Title.mp3             → 标题 Title
 */

const fs = require('fs');
const path = require('path');

// 可自动收录的音频扩展名
const AUDIO_EXT = ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wav'];

// 保存配置里手写歌单的原始副本，避免重复扫描时不断叠加
const RAW_PLAYLIST = Symbol('rawPlaylist');

// ---------------------------------------------------------------- ID3 标签

/** ID3v2 的 4 字节「syncsafe」整数 */
function syncSafeInt(buf, offset) {
    return ((buf[offset] & 0x7f) << 21) |
        ((buf[offset + 1] & 0x7f) << 14) |
        ((buf[offset + 2] & 0x7f) << 7) |
        (buf[offset + 3] & 0x7f);
}

/** 交互字节序（UTF-16BE → UTF-16LE） */
function swap16(buf) {
    const out = Buffer.from(buf);
    for (let i = 0; i + 1 < out.length; i += 2) {
        const tmp = out[i];
        out[i] = out[i + 1];
        out[i + 1] = tmp;
    }
    return out;
}

/** 解码 ID3v2 文本帧，只取第一个 \0 之前的内容 */
function decodeTagText(payload) {
    if (!payload || payload.length === 0) return '';
    const encoding = payload[0];
    const body = payload.subarray(1);
    let text;
    if (encoding === 1) { // UTF-16，带 BOM
        if (body.length >= 2 && body[0] === 0xff && body[1] === 0xfe) {
            text = body.subarray(2).toString('utf16le');
        } else if (body.length >= 2 && body[0] === 0xfe && body[1] === 0xff) {
            text = swap16(body.subarray(2)).toString('utf16le');
        } else {
            text = body.toString('utf16le');
        }
    } else if (encoding === 2) { // UTF-16BE
        text = swap16(body).toString('utf16le');
    } else if (encoding === 3) { // UTF-8
        text = body.toString('utf8');
    } else { // 0 = ISO-8859-1
        text = body.toString('latin1');
    }
    const nul = text.indexOf('\u0000');
    return (nul >= 0 ? text.slice(0, nul) : text).trim();
}

/** 读取 ID3v2 的 TIT2 / TPE1，识别不了时返回 null */
function readId3v2(file) {
    let fd;
    try {
        fd = fs.openSync(file, 'r');
        const head = Buffer.alloc(10);
        if (fs.readSync(fd, head, 0, 10, 0) < 10) return null;
        if (head.toString('latin1', 0, 3) !== 'ID3') return null;

        const major = head[3];
        const flags = head[5];
        const tagSize = syncSafeInt(head, 6);
        if (tagSize <= 0 || tagSize > 32 * 1024 * 1024) return null;

        const body = Buffer.alloc(tagSize);
        fs.readSync(fd, body, 0, tagSize, 10);

        let offset = 0;
        if (major !== 2 && (flags & 0x40)) { // 扩展头
            offset = major === 3 ? 4 + body.readUInt32BE(0) : syncSafeInt(body, 0);
        }

        const frames = {};
        const idLength = major === 2 ? 3 : 4;
        const headerLength = major === 2 ? 6 : 10;

        while (offset + headerLength <= body.length) {
            const id = body.toString('latin1', offset, offset + idLength);
            if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // 进入填充区

            let size;
            if (major === 2) {
                size = (body[offset + 3] << 16) | (body[offset + 4] << 8) | body[offset + 5];
            } else if (major === 4) {
                size = syncSafeInt(body, offset + 4);
            } else {
                size = body.readUInt32BE(offset + 4);
            }

            const start = offset + headerLength;
            if (size <= 0 || start + size > body.length) break;

            const payload = body.subarray(start, start + size);
            if (id === 'TIT2' || id === 'TT2') frames.title = decodeTagText(payload);
            else if (id === 'TPE1' || id === 'TP1') frames.artist = decodeTagText(payload);

            offset = start + size;
        }
        return frames;
    } catch (err) {
        return null;
    } finally {
        if (fd !== undefined) {
            try { fs.closeSync(fd); } catch (err) { /* 忽略关闭失败 */ }
        }
    }
}

/** 读取文件末尾 128 字节的 ID3v1 标签，识别不了时返回 null */
function readId3v1(file) {
    let fd;
    try {
        const stat = fs.statSync(file);
        if (stat.size < 128) return null;
        fd = fs.openSync(file, 'r');
        const buf = Buffer.alloc(128);
        fs.readSync(fd, buf, 0, 128, stat.size - 128);
        if (buf.toString('latin1', 0, 3) !== 'TAG') return null;

        const field = (start) => buf.toString('latin1', start, start + 30)
            .replace(/\u0000.*$/s, '')
            .trim();
        return { title: field(3), artist: field(33) };
    } catch (err) {
        return null;
    } finally {
        if (fd !== undefined) {
            try { fs.closeSync(fd); } catch (err) { /* 忽略关闭失败 */ }
        }
    }
}

/** 合并 ID3v2 / ID3v1 的标题与歌手 */
function readTags(file) {
    const v2 = readId3v2(file) || {};
    const v1 = readId3v1(file) || {};
    return {
        title: (v2.title || v1.title || '').trim(),
        artist: (v2.artist || v1.artist || '').trim()
    };
}

// ---------------------------------------------------------------- 文件名推断

/** 把 kebab-case / snake_case 文件名还原成可读标题 */
function prettify(base) {
    const words = base
        .replace(/[_.]+/g, ' ')
        .replace(/\s*[-–—]\s*/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return base;
    return words
        .map((word) => (/^[a-z]/.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word))
        .join(' ');
}

/** 从文件名推断 title / artist */
function parseFileName(file) {
    const base = path.basename(file, path.extname(file)).trim();

    let matched = /^(.+?)\s*[「『](.+?)[」』]\s*$/.exec(base);
    if (matched) {
        return { artist: matched[1].trim(), title: matched[2].trim() };
    }

    matched = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
    if (matched) {
        return { artist: matched[1].trim(), title: matched[2].trim() };
    }

    return { title: prettify(base), artist: '' };
}

// ---------------------------------------------------------------- 扫描与合并

/** 生成可放进 <audio src> 的 URL，逐段转义文件名里的空格、引号、CJK 等字符 */
function encodeUrl(segments) {
    return '/' + segments.map((segment) => encodeURIComponent(segment)).join('/');
}

/** 去重用的 key：忽略前导斜杠和 URL 转义差异 */
function srcKey(src) {
    let key = String(src || '').trim().replace(/^\/+/, '');
    try {
        key = decodeURIComponent(key);
    } catch (err) { /* 不是合法转义就按原样比较 */ }
    return key.toLowerCase();
}

/** 列出目录下的音频文件，按文件名排序（autoScanSort: mtime 时改按修改时间） */
function listAudioFiles(dir, sortBy) {
    let names;
    try {
        names = fs.readdirSync(dir);
    } catch (err) {
        return [];
    }

    const files = names
        .filter((name) => AUDIO_EXT.includes(path.extname(name).toLowerCase()))
        .map((name) => path.join(dir, name))
        .filter((file) => {
            try { return fs.statSync(file).isFile(); } catch (err) { return false; }
        });

    const byName = (a, b) => {
        const left = a.toLowerCase();
        const right = b.toLowerCase();
        return left < right ? -1 : (left > right ? 1 : 0);
    };

    if (sortBy === 'mtime') {
        files.sort((a, b) => {
            const diff = fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs;
            return diff !== 0 ? diff : byName(a, b);
        });
    } else {
        files.sort(byName);
    }
    return files;
}

/** 把一个音频文件转成播放列表条目 */
function toTrack(file, dirName, fallbackArtist) {
    const tags = readTags(file);
    const parsed = parseFileName(file);
    const title = tags.title || parsed.title || path.basename(file, path.extname(file));
    const artist = tags.artist || parsed.artist || fallbackArtist || '';
    return {
        title,
        artist,
        src: encodeUrl([dirName, path.basename(file)])
    };
}

/**
 * 用「手写歌单 + 目录扫描」重建 music.playlist，并写回主题配置。
 * 其它模板（config.pug / music-player.pug）读到的就是合并后的结果。
 */
function buildPlaylist(hexo) {
    const theme = hexo.theme && hexo.theme.config;
    if (!theme || !theme.music) return null;

    const music = theme.music;

    // 第一次运行时把手写歌单留存下来，后续 regenerate 都从这份原始数据重建
    if (!music[RAW_PLAYLIST]) {
        music[RAW_PLAYLIST] = Array.isArray(music.playlist) ? music.playlist.slice() : [];
    }

    const merged = music[RAW_PLAYLIST].map((item) => Object.assign({}, item));

    if (music.autoScan === false) {
        music.playlist = merged;
        return merged;
    }

    const dirName = music.autoScanDir || 'music';
    const sourceDir = hexo.config.source_dir || 'source';
    const absDir = path.join(hexo.base_dir, sourceDir, dirName);
    const files = listAudioFiles(absDir, music.autoScanSort);
    const seen = new Set(merged.map((item) => srcKey(item.src)));

    let added = 0;
    files.forEach((file) => {
        const track = toTrack(file, dirName, music.autoScanArtist);
        const key = srcKey(track.src);
        if (seen.has(key)) return;
        seen.add(key);
        merged.push(track);
        added += 1;
    });

    music.playlist = merged;
    if (added > 0) {
        hexo.log.info('music: 自动追加 %d 首曲目，当前歌单共 %d 首', added, merged.length);
    }
    return merged;
}

// ---------------------------------------------------------------- 注册 Hexo 钩子

// Hexo 加载 scripts/*.js 时会以函数参数注入 hexo；用 node 直接 require 时没有该变量
if (typeof hexo !== 'undefined' && hexo && hexo.extend && hexo.extend.filter) {
    hexo.extend.filter.register('before_generate', function () {
        try {
            buildPlaylist(hexo);
        } catch (err) {
            hexo.log.warn('music: 自动扫描歌单失败，本次只使用主题配置里的 playlist（%s）', err.message);
        }
    });
}

module.exports = {
    buildPlaylist,
    readTags,
    readId3v1,
    readId3v2,
    parseFileName,
    prettify,
    srcKey,
    encodeUrl,
    listAudioFiles
};
