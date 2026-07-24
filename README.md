# CCTV 节目官网 API (tv.cctv.com)

基于 tv.cctv.com 和 cntv.cn 数据构建的 RESTful API 代理服务，提供节目单、直播、搜索等功能。

## 快速开始

```bash
npm install
npm start
```

服务默认运行在 `http://localhost:3000`

## API 接口列表

### 1. 获取所有频道列表
```
GET /api/cctv/channels
```
返回全部18个CCTV频道的 code、name、liveUrl、epgUrl。

---

### 2. 获取频道节目单（EPG）
```
GET /api/cctv/epg?channel=cctv1&day=2026-07-24
```
| 参数 | 必选 | 说明 |
|------|------|------|
| channel | 否 | 频道代码，默认 cctv1 |
| day | 否 | 日期 YYYY-MM-DD 或 YYYYMMDD，默认今天 |

**响应示例：**
```json
{
  "channel": { "code": "cctv1", "name": "CCTV-1 综合" },
  "day": "2026-07-24",
  "programs": [
    {
      "id": "...",
      "title": "新闻联播",
      "startTime": "19:00",
      "endTime": "19:30",
      "description": "",
      "image": ""
    }
  ],
  "total": 24
}
```

> 优先使用 CNTV API，失败则从页面 HTML 解析。

---

### 3. 首页热门内容
```
GET /api/cctv/hot
```
返回：
- `hotPrograms`: 热门节目（最多15条）
- `hotNews`: 今日热点新闻（最多10条）
- `liveRecommendations`: 直播推荐
- `hotSearches`: 搜索热词

---

### 4. 搜索节目
```
GET /api/cctv/search?q=新闻联播&limit=20
```
从多个来源聚合搜索结果：CNTV 搜索 API + 频道 EPG + 搜索页面。

---

### 5. 直播信息
```
GET /api/cctv/live?channel=cctv1
```
返回直播间页面 URL、m3u8 流地址、rtmp 地址。

---

### 6. 分类节目
```
GET /api/cctv/category?type=documentary&limit=20&page=1
```
| 参数 | 必选 | 说明 |
|------|------|------|
| type | 否 | drama(电视剧) \| animation(动画片) \| documentary(纪录片) \| special(特别节目) |
| limit | 否 | 数量限制，默认20 |
| page | 否 | 页码，默认1 |

---

## 支持频道

| 代码 | 频道 | 代码 | 频道 |
|------|------|------|------|
| cctv1 | CCTV-1 综合 | cctv9 | CCTV-9 纪录 |
| cctv2 | CCTV-2 财经 | cctv10 | CCTV-10 科教 |
| cctv3 | CCTV-3 综艺 | cctv11 | CCTV-11 戏曲 |
| cctv4 | CCTV-4 中文国际 | cctv12 | CCTV-12 社会与法 |
| cctv5 | CCTV-5 体育 | cctv13 | CCTV-13 新闻 |
| cctv5p | CCTV-5+ 体育赛事 | cctv14 | CCTV-14 少儿 |
| cctv6 | CCTV-6 电影 | cctv15 | CCTV-15 音乐 |
| cctv7 | CCTV-7 国防军事 | cctv16 | CCTV-16 奥林匹克 |
| cctv8 | CCTV-8 电视剧 | cctv17 | CCTV-17 农业农村 |
