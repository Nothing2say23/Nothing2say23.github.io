<font size=4>

# Nothing2say.github.io
基于Pug型模板Fan的博客

## 功能增添
添加了`本地搜索`和`友链`的功能，搜索使用algolia的索引库实现。

## 音乐播放器
- 播放器在右侧栏，音频文件统一放在 `source/music/` 目录下，曲目清单由 `themes/Fan/_config.yml` 的 `music.playlist` 定义。
- **新增歌曲不需要改配置**：把音频文件（`.mp3/.m4a/.aac/.ogg/.opus/.flac/.wav`）放进 `source/music/`，构建时 `scripts/music-playlist.js` 会自动扫描目录，把没写进 `playlist` 的文件追加到歌单末尾。手写条目保持原顺序，同名文件不会重复追加。
- 标题/歌手优先读取音频的 ID3 标签；没有标签时按文件名识别，推荐 `歌手「歌名」.mp3` 或 `歌手 - 歌名.mp3`，例如 `Justice「Flower In A Hurricane」.mp3`。
- 相关配置：`music.autoScan`（默认 `true`，设为 `false` 只用手写清单）、`music.autoScanDir`（默认 `music`）、`music.autoScanSort`（`name` 按文件名，`mtime` 按修改时间）、`music.autoScanArtist`（识别不出歌手时的兜底值）。
- 远端上传：仓库里的 `.github/workflows/deploy.yml` 会在向 `source` 分支推送时（包括在网页上直接上传 `source/music/` 里的文件）自动执行 `hexo clean && hexo generate` 并发布到 `master`，上传完等 Actions 跑完刷新页面即可。

</font>