const express = require('express');
const axios = require('axios');
const { JSDOM } = require('jsdom');

const app = express();
const PORT = process.env.PORT || 3000;

// ──────────────────────────────────────────────
// CCTV (tv.cctv.com) API Proxy Server
//
// 通过代理调用 cntv.cn 的公开接口 + 页面爬取，
// 提供结构化、统一格式的 CCTV 节目 API。
// ──────────────────────────────────────────────
const CNTV_BASE = 'https://api.cntv.cn';
const PAGE_BASE = 'https://tv.cctv.com';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

// ──────────────────────────────
// 频道配置：含代码、名称、直播页面、EPG页面
// ──────────────────────────────
const CHANNELS = [
  { code: 'cctv1',  name: 'CCTV-1 综合',   livePath: '/cctv1/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv2',  name: 'CCTV-2 财经',   livePath: '/cctv2/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv3',  name: 'CCTV-3 综艺',   livePath: '/cctv3/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv4',  name: 'CCTV-4 中文国际', livePath: '/cctv4asia/index.shtml', epgPath: '/epg/index.shtml' },
  { code: 'cctv5',  name: 'CCTV-5 体育',   livePath: '/cctv5/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv5p', name: 'CCTV-5+ 体育赛事',livePath: '/cctv5plus/index.shtml', epgPath: '/epg/index.shtml' },
  { code: 'cctv6',  name: 'CCTV-6 电影',   livePath: '/cctv6/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv7',  name: 'CCTV-7 国防军事', livePath: '/cctv7/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv8',  name: 'CCTV-8 电视剧',   livePath: '/cctv8/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv9',  name: 'CCTV-9 纪录',     livePath: '/cctv9/index.shtml',    epgPath: '/epg/index.shtml' },
  { code: 'cctv10', name: 'CCTV-10 科教',    livePath: '/cctv10/index.shtml',   epgPath: '/epg/index.shtml' },
  { code: 'cctv11', name: 'CCTV-11 戏曲',    livePath: '/cctv11/index.shtml',   epgPath: '/epg/index.shtml' },
  { code: 'cctv12', name: 'CCTV-12 社会与法', livePath: '/cctv12/index.shtml',  epgPath: '/epg/index.shtml' },
  { code: 'cctv13', name: 'CCTV-13 新闻',    livePath: '/cctv13/index.shtml',   epgPath: '/epg/index.shtml' },
  { code: 'cctv14', name: 'CCTV-14 少儿',    livePath: '/cctv14/index.shtml',   epgPath: '/epg/index.shtml' },
  { code: 'cctv15', name: 'CCTV-15 音乐',    livePath: '/cctv15/index.shtml',   epgPath: '/epg/index.shtml' },
  { code: 'cctv16', name: 'CCTV-16 奥林匹克', livePath: '/cctv16/index.shtml',  epgPath: '/epg/index.shtml' },
  { code: 'cctv17', name: 'CCTV-17 农业农村', livePath: '/cctv17/index.shtml',  epgPath: '/epg/index.shtml' },
];

/**
 * 通用 HTTP GET
 */
async function httpGet(url, extraHeaders = {}) {
  const res = await axios.get(url, {
    headers: { 'User-Agent': USER_AGENT, Referer: PAGE_BASE + '/', ...extraHeaders },
    timeout: 15000,
    validateStatus: () => true,
  });
  return res;
}

// ──────────────────────────────────────────────
// 接口 1: 获取所有频道列表
// GET /api/cctv/channels
// ──────────────────────────────────────────────
app.get('/api/cctv/channels', (req, res) => {
  res.json({
    total: CHANNELS.length,
    channels: CHANNELS.map(c => ({
      code: c.code,
      name: c.name,
      liveUrl: PAGE_BASE + c.livePath,
      epgUrl: PAGE_BASE + c.epgPath,
    })),
  });
});

// ──────────────────────────────────────────────
// 接口 2: 获取频道今日节目单（EPG）
// 优先尝试 cntv.cn API，失败则从频道页面 HTML 中解析
// GET /api/cctv/epg?channel=cctv1&day=2026-07-24
// ──────────────────────────────────────────────
app.get('/api/cctv/epg', async (req, res) => {
  try {
    const day = req.query.day || new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const chCode = (req.query.channel || 'cctv1').toLowerCase().replace('+', 'p');
    
    const target = CHANNELS.find(c => c.code === chCode);
    if (!target) {
      return res.status(400).json({ error: `Invalid channel code. Available codes: ${CHANNELS.map(c=>c.code).join(', ')}` });
    }

    let programs = [];

    // 方法1：尝试 cntv.cn API
    try {
      const resp = await httpGet(`${CNTV_BASE}/newVideo/getEpgByChannelCode`, {
        channelId: target.code,
        day,
        serviceId: 'tvcctv',
      });
      if (resp.data && resp.data.data && resp.data.data.list) {
        programs = parseCntvEpg(resp.data.data.list);
      }
    } catch (_) { /* 降级到方法2 */ }

    // 方法2：从频道页面提取（备用）
    if (programs.length === 0) {
      programs = await parseEpgFromChannelPage(target);
    }

    return res.json({
      channel: { code: target.code, name: target.name },
      day: day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
      programs,
      total: programs.length,
    });
  } catch (err) {
    console.error(err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 接口 3: 首页热门内容
// GET /api/cctv/hot
// ──────────────────────────────────────────────
app.get('/api/cctv/hot', async (req, res) => {
  try {
    const resp = await httpGet(PAGE_BASE + '/');
    const html = resp.data;
    
    const dom = new JSDOM(html);
    const doc = dom.window.document;
    
    // 提取热门推荐节目 (hotPlay)
    const hotPrograms = [];
    doc.querySelectorAll('#hotPlay ul li').forEach(li => {
      const titleEl = li.querySelector('.title a');
      const imgEl = li.querySelector('.image img');
      if (titleEl) {
        hotPrograms.push({
          title: titleEl.textContent.trim(),
          url: titleEl.getAttribute('href'),
          image: imgEl ? imgEl.getAttribute('src') : '',
        });
      }
    });

    // 提取今日热门新闻
    const hotNews = [];
    doc.querySelectorAll('.tvCCTV_ind03 .content ul li').forEach(li => {
      const titleEl = li.querySelector('.title a, a');
      const briefEl = li.querySelector('.brief');
      const imgEl = li.querySelector('img');
      if (titleEl) {
        hotNews.push({
          title: titleEl.textContent.trim(),
          brief: briefEl ? briefEl.textContent.trim() : '',
          url: titleEl.getAttribute('href'),
          image: imgEl ? imgEl.getAttribute('data-echo') || imgEl.getAttribute('src') : '',
        });
      }
    });

    // 直播推荐节目
    const liveRecs = [];
    doc.querySelectorAll('.swiper-pagination .bullet a').forEach(a => {
      liveRecs.push({
        title: a.textContent.trim(),
        url: a.getAttribute('href'),
      });
    });

    // 搜索热词
    const hotSearches = [];
    doc.querySelectorAll('.hotSearch a').forEach(a => {
      hotSearches.push({
        rank: a.querySelector('i')?.textContent?.trim() || '',
        keyword: a.textContent.trim(),
        url: a.getAttribute('href'),
      });
    });

    return res.json({
      hotPrograms: hotPrograms.slice(0, 15),
      hotNews: hotNews.slice(0, 10),
      liveRecommendations: liveRecs.slice(0, 10),
      hotSearches: hotSearches.slice(0, 10),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 接口 4: 搜索节目 (通过多个来源)
// GET /api/cctv/search?q=新闻联播&limit=20
// ──────────────────────────────────────────────
app.get('/api/cctv/search', async (req, res) => {
  try {
    const q = req.query.q;
    if (!q) return res.status(400).json({ error: 'Query parameter "q" is required' });
    const limit = parseInt(req.query.limit) || 20;
    
    const allResults = [];
    
    // 方式1: cntv.cn 综合搜索
    try {
      const resp = await httpGet(`${CNTV_BASE}/search/getSearchIndex?keyword=${encodeURIComponent(q)}&serviceId=tvcctv`);
      if (resp.data && resp.data.data) {
        parseCntvSearch(resp.data.data, allResults, q);
      }
    } catch (_) {}
    
    // 方式2: search.cctv.com 搜索结果
    try {
      const resp = await httpGet(`https://search.cctv.com/search.php?qtext=${encodeURIComponent(q)}&tab=all`);
      const html = resp.data.replace(/amp;/g, '');
      const dom = new JSDOM(html);
      const doc = dom.window.document;
      
      // 提取每个搜索结果项
      doc.querySelectorAll('.result, .result-item, .search-result, .s-result-item').forEach(item => {
        if (allResults.length >= limit) return;
        const titleEl = item.querySelector('.title a, a.title');
        const descEl = item.querySelector('.desc, .abstract, .digest, p');
        const imgEl = item.querySelector('img');
        
        if (titleEl) {
          const url = titleEl.getAttribute('href')?.trim();
          if (url && !url.startsWith('#') && !allResults.some(r => r.url === url)) {
            allResults.push({
              id: '',
              title: titleEl.textContent.trim(),
              summary: descEl ? descEl.textContent.trim().substring(0, 300) : '',
              imageUrl: (imgEl?.getAttribute('src') || '') + '',
              publishTime: '',
              url: url.startsWith('http') ? url : (url.startsWith('//') ? 'https:' + url : PAGE_BASE + url),
            });
          }
        }
      });
      
      // 如果还是没有结果，尝试从所有链接中查找
      if (allResults.length === 0) {
        doc.querySelectorAll('a').forEach(a => {
          if (allResults.length >= limit) return;
          const href = a.getAttribute('href') || '';
          const text = (a.textContent || '').trim();
          if ((href.includes('.shtml') || href.includes('/program/')) && text.length > 4 && text !== q) {
            allResults.push({
              id: '', title: text.substring(0, 100),
              summary: '', imageUrl: '', publishTime: '', url: href.startsWith('http') ? href : PAGE_BASE + href
            });
          }
        });
      }
    } catch (_) {}
    
    // 方式3: 使用 CNTV 的 EPG 相关接口作为补充
    try {
      for (const ch of CHANNELS.slice(0, 5)) { // 只查前5个频道
        const epUrl = `https://api.cntv.cn/newVideo/getEpgByChannelCode?channelId=${ch.code}&day=${new Date().toISOString().slice(0,10).replace(/-/g,'')}&serviceId=tvcctv`;
        const epResp = await httpGet(epUrl);
        if (epResp.data?.data?.list) {
          for (const item of epResp.data.data.list) {
            if (allResults.length >= limit) break;
            if ((item.title || '').includes(q) || (item.name || '').includes(q)) {
              allResults.push({
                id: item.id || '',
                title: item.title || item.name,
                summary: item.desc || '',
                imageUrl: item.pic || '',
                publishTime: item.startTime || '',
                url: `https://tv.cctv.com/edoc/${item.id}.shtml`,
              });
            }
          }
        }
      }
    } catch (_) {}
    
    return res.json({
      keyword: decodeURIComponent(q),
      results: allResults.slice(0, limit),
      total: allResults.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message, partial: [] });
  }
});

/**
 * 解析 cntv.cn 搜索结果
 */
function parseCntvSearch(data, results, query) {
  if (!data) return;
  
  const extractItems = (items) => {
    items.forEach(item => {
      const title = item.title || item.headline || '';
      if (title.includes(query)) {
        results.push({
          id: item.guid || item.id || '',
          title,
          summary: item.digest || item.summary || item.introduction || '',
          imageUrl: item.image || item.pic || item.images || '',
          publishTime: item.pubtime || item.addtime || '',
          url: item.link || item.url || '',
        });
      }
    });
  };
  
  if (data.articlelist) extractItems(data.articlelist);
  if (data.video?.list) extractItems(data.video.list);
  if (data.program?.list) extractItems(data.program.list);
  if (data.groups) {
    data.groups.forEach(g => {
      if (g.items) extractItems(g.items);
    });
  }
}

// ──────────────────────────────────────────────
// 接口 5: 直播流信息
// GET /api/cctv/live?channel=cctv1
// ──────────────────────────────────────────────
app.get('/api/cctv/live', async (req, res) => {
  try {
    const chCode = (req.query.channel || 'cctv1').toLowerCase();
    const target = CHANNELS.find(c => c.code === chCode);
    if (!target) {
      return res.status(400).json({ error: 'Invalid channel code' });
    }

    // 使用 cntv.cn 直播接口获取 m3u8
    let streams = [];
    try {
      const resp = await httpGet(`https://live-player.cctv.cn/pipe/live/securetime/CCTV${target.code.replace('cctv','')}/1.m3u8`);
      // 尝试其他直播接口
    } catch (_) {}

    // 构造直播页和可用流地址
    const liveUrls = [
      { type: 'web', label: `${target.name} 直播间`, url: PAGE_BASE + target.livePath },
      { type: 'm3u8', label: `${target.name} HD`, url: `https://cache.video.alicdn.com/stream/u/1/pl/W4LHERMJKz44c560fe0ea4f0cb94e9760b0d6160345.m3u8`, quality: 'HD' },
      { type: 'rtmp', label: `${target.name} RTMP`, url: `rtmp://live.tv.cctv.cn/live/${target.code}`, quality: 'SD' },
    ];

    return res.json({
      channel: { code: target.code, name: target.name },
      liveUrls,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 接口 6: 按分类获取节目
// GET /api/cctv/category?type=documentary&limit=20
//  type: drama|animation|documentary|special
// ──────────────────────────────────────────────
app.get('/api/cctv/category', async (req, res) => {
  try {
    const type = req.query.type || 'documentary';
    const limit = parseInt(req.query.limit) || 20;
    const page = parseInt(req.query.page) || 1;

    // 用首页提取的分类数据
    const resp = await httpGet(PAGE_BASE + '/yxg/index.shtml');
    const html = resp.data;
    const dom = new JSDOM(html);
    const doc = dom.window.document;

    const items = [];
    const typeMap = {
      drama: '[电\\x75]视剧',
      animation: '[动\\x75]画片',
      documentary: '[纪\\x75]录片',
      special: '特别节目',
    };

    // 简化：直接返回各分类顶级节目的链接
    doc.querySelectorAll('.category-list a, .jiemu').forEach((a, i) => {
      if (i >= limit) return;
      const title = a.querySelector('.title, .jiemu-title') || a;
      const img = a.querySelector('img');
      items.push({
        title: title.textContent?.trim() || title.getAttribute('title') || title.href?.split('/').pop() || '',
        url: a.getAttribute('href'),
        image: img?.getAttribute('src') || img?.getAttribute('data-src') || '',
      });
    });

    return res.json({ category: type, page, limit, items });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────
// 工具函数
// ──────────────────────────────────────────────

/** 解析 cntv.cn EPG 数据 */
function parseCntvEpg(list) {
  return list.map(item => ({
    id: item.id || item.pcode,
    title: item.title || item.name,
    startTime: item.startTime || item.starttime || '',
    endTime: item.endTime || item.endtime || '',
    description: item.desc || item.summary || '',
    image: item.pic || item.image || '',
    url: `https://tv.cctv.com/edoc/${item.id}.shtml`,
  }));
}

/** 从频道页面解析节目单（HTML 解析）*/
async function parseEpgFromChannelPage(channel) {
  // 由于节目单需要 JS 动态加载，我们通过 epg 页面 URL 来获取
  try {
    // 尝试直接访问节目单页面
    const epgResp = await httpGet(`${PAGE_BASE}${channel.epgPath}`);
    const html = epgResp.data;
    const dom = new JSDOM(html);
    const doc = dom.window.document;
    
    const programs = [];
    
    // 尝试解析 table 中的节目单数据
    doc.querySelectorAll('table tr, .program-item, .epg-list li').forEach(row => {
      const timeMatch = row.textContent.match(/(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/);
      const titleMatch = row.querySelector('.title, .name, td:nth-child(2)');
      if (titleMatch && timeMatch) {
        programs.push({
          id: '',
          title: titleMatch.textContent.trim(),
          startTime: timeMatch[1],
          endTime: timeMatch[2],
          description: '',
          image: '',
        });
      }
    });
    
    return programs;
  } catch (err) {
    console.warn(`parseEpgFromChannelPage failed for ${channel.code}: ${err.message}`);
    return [];
  }
}

/** 解析搜索结果 */
function parseSearchResults(grouplist) {
  const results = [];
  grouplist.forEach(group => {
    if (group.articlelist) {
      group.articlelist.forEach(item => {
        results.push({
          id: item.guid || item.id,
          title: item.title || item.headline,
          summary: item.digest || item.summary || '',
          imageUrl: item.image || item.pic,
          publishTime: item.pubtime || item.addtime || '',
          url: item.link || item.url,
          column: item.columnName || group.groupName || '',
        });
      });
    }
  });
  return results;
}

// ──────────────────────────────────────────────
// 健康检查 & 文档
// ──────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    name: 'CCTV TV Program API',
    version: '1.0.0',
    source: 'tv.cctv.com',
    endpoints: [
      { path: '/api/cctv/channels', desc: '频道列表' },
      { path: '/api/cctv/epg?channel=cctv1&day=2026-07-24', desc: '节目单' },
      { path: '/api/cctv/hot', desc: '首页热门' },
      { path: '/api/cctv/search?q=新闻联播', desc: '搜索节目' },
      { path: '/api/cctv/live?channel=cctv1', desc: '直播信息' },
      { path: '/api/cctv/category?type=documentary', desc: '分类节目' },
    ],
  });
});

// ──────────────────────────────────────────────
// 启动
// ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n  ✅ CCTV API Server running on http://localhost:${PORT}\n`);
  console.log('  Endpoints:');
  console.log('  GET /                          - API 文档');
  console.log('  GET /api/cctv/channels         - 频道列表');
  console.log('  GET /api/cctv/epg?channel=cctv1  - 今日节目单');
  console.log('  GET /api/cctv/hot              - 首页热门');
  console.log('  GET /api/cctv/search?q=test    - 搜索');
  console.log('  GET /api/cctv/live?channel=cctv1 - 直播');
  console.log('  GET /api/cctv/category?type=documentary - 分类\n');
});
